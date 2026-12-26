#!/usr/bin/env bash
# Builds static/airport-overlay.pmtiles on a rented Ubicloud VM, and replaces
# the file that is there.
#
#   UBI_TOKEN=... scripts/data/build-airport-overlay.sh [PBF_URL ...]
#
# Without URLs it builds the whole planet. The build runs on the VM on its own,
# so Ctrl+C or a lost connection only stops the watching. Run the script again
# to pick the same build up. The VM is destroyed when the build has ended, and
# the script says so whenever it may have left one running.
set -euo pipefail
cd "$(dirname "$0")/../.."
exec </dev/null # ssh would read the terminal, which freezes a background run

VM=eu-central-h1/airtrail-overlay # one fixed name, so there is never a second VM
OUT=static/airport-overlay.pmtiles
DIR=$HOME/.cache/airtrail-overlay # SSH key, build log and unfinished download
JOB=$DIR/job                      # everything in here is copied to the VM
POLL=${POLL:-30}

say() { printf '%s %s\n' "$(date +%H:%M)" "$*"; }
die() { say "$*" >&2 || true; exit 1; }
opts=(-i "$DIR/key" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=10
  -o ServerAliveInterval=10 -o StrictHostKeyChecking=accept-new
  -o "UserKnownHostsFile=$DIR/known_hosts")
on_vm() { ubi vm "$VM" ssh "${opts[@]}" -- "$1"; }
copy() { ubi vm "$VM" scp -q "${opts[@]}" "$@"; }

rented=
gone() { rented= && rm -f "$DIR/rented"; }
warn_if_rented() {
  [ -z "$rented" ] || printf '%s\n' '' \
    "THE VM $VM MAY STILL BE RUNNING. It costs about \$6 a day until you destroy it." \
    "  Pick the build up again: run this script again" \
    "  Throw it away:           ubi vm $VM destroy" >&2
}
trap warn_if_rented EXIT
trap 'exit 130' INT TERM HUP PIPE

# Fails when Ubicloud gives no answer, which must not pass for "no VM".
fetch_vms() {
  vms=$(ubi vm list --no-headers --fields=location,name | awk 'NF { print $1 "/" $2 }')
}
vm_listed() { [[ $'\n'$vms$'\n' == *$'\n'$VM$'\n'* ]]; }

# Ubicloud only schedules the removal, so this waits until the VM is gone.
destroy() {
  say "Destroying $VM"
  for _ in {1..20}; do
    ubi vm "$VM" destroy -f >/dev/null || true
    if fetch_vms && ! vm_listed; then
      gone
      say "$VM is gone. VMs left in this project: ${vms:-none}"
      return
    fi
    sleep "$POLL"
  done
  return 1
}

for url in "$@"; do
  [[ $url =~ ^https://[^[:space:]]+\.osm\.pbf$ ]] ||
    die "Not an https URL of an .osm.pbf file: $url"
done
[ $# -gt 0 ] || set -- https://planet.openstreetmap.org/pbf/planet-latest.osm.pbf

mkdir -p "$JOB"
# Two runs would replace each other's SSH key. macOS has no `flock` command, so
# Perl takes the lock (6 is LOCK_EX | LOCK_NB), and it lasts as long as fd 9.
exec 9>"$DIR/lock"
perl -e 'open(LOCK, ">&=", 9) && flock(LOCK, 6) or exit 1' ||
  die "This script is already running in another terminal."

token=$(printf %s "${UBI_TOKEN:?}" | shasum -a 256)
fetch_vms || die "No answer from Ubicloud, so $VM may or may not be running."
if vm_listed; then
  rented=1
  say "Found $VM from an earlier run, picking its build up. New URLs are ignored."
  [ -e "$DIR/key" ] || die "Its SSH key is missing from $DIR, so all you can do is throw it away."
  say "It builds: $(xargs <"$JOB/urls")"
else
  # Another token can belong to another project, whose VMs aren't in the list.
  [ ! -e "$DIR/rented" ] || [ "$(cat "$DIR/rented")" = "$token" ] ||
    die "An earlier run rented $VM with another UBI_TOKEN. Use that one, or delete $DIR/rented if the VM is gone."
  bun build scripts/data/generate-airport-overlay.js --target=node --outfile="$JOB/generate.mjs"
  bun build scripts/data/check-airport-overlay.js --target=node --outfile="$JOB/check.mjs"
  printf '%s\n' "$@" >"$JOB/urls"
  rm -f "$DIR/key" "$DIR/key.pub" "$DIR/known_hosts"
  ssh-keygen -q -t ed25519 -N '' -C airtrail-overlay -f "$DIR/key"
  say "Creating $VM. It costs about \$6 a day, and this script destroys it at the end."
  say "If the script gets killed, run it again or run: ubi vm $VM destroy"
  rented=1
  echo "$token" >"$DIR/rented"
  ubi vm "$VM" create --size=standard-8 --storage-size=160 \
    --boot-image=ubuntu-resolute "$(cat "$DIR/key.pub")"
fi

# Runs on the VM. `status` only appears after the archive passed the check.
cat >"$JOB/build.sh" <<'EOS'
set -euo pipefail
cloud-init status --wait || true # first boot holds the package lock
sudo apt-get update -q || { sleep 60 && sudo apt-get update -q; }
sudo apt-get install -qy -o DPkg::Lock::Timeout=600 osmium-tool tippecanoe nodejs wget
inputs=()
while read -r url; do
  file=${url##*/}
  wget --progress=dot:giga "$url"
  wget -nv -O- "$url.md5" | md5sum -c -
  inputs+=("--input=$file")
done <urls
node generate.mjs --temp-dir=tmp --output=out.pmtiles "${inputs[@]}"
echo 'Checking the archive'
node check.mjs out.pmtiles
sha256sum out.pmtiles | cut -d' ' -f1 >status.new
mv status.new status
EOS

# The sleep lets the build take its lock before the connection closes.
start='cd job && { setsid nohup flock -n lock timeout 6h bash build.sh >build.log 2>&1 </dev/null & } && sleep 1'
probe='
if [ ! -e job/lock ]; then echo new
elif ! flock -n job/lock true; then
  echo "running: $(tail -c 300 job/build.log | tr "\r" "\n" | tail -n 1)"
elif [ -e job/status ]; then echo "done $(cat job/status)"
else echo failed
fi'

stuck=0 # polls in a row without a running build, 40 is about 20 minutes
while :; do
  stuck=$((stuck + 1))
  state=$(on_vm "$probe" 2>"$DIR/ssh-error") || state=unreachable
  case $state in
  new) copy -r "$JOB" : && on_vm "$start" && say 'Build started' ;;
  running*)
    stuck=0
    say "$state"
    ;;
  done*)
    say 'Build finished, downloading'
    if copy :job/out.pmtiles "$DIR/part" &&
      echo "${state#done }  $DIR/part" | shasum -a 256 -c --status; then break; fi
    say 'The download is incomplete, trying again'
    ;;
  failed)
    if copy :job/build.log "$DIR/build.log"; then
      tail -n 20 "$DIR/build.log"
      say "Build failed. Full log: $DIR/build.log"
      destroy
      exit 1
    fi
    ;;
  *)
    if fetch_vms && ! vm_listed; then
      gone
      die "$VM is gone, nothing was saved."
    fi
    say "Can't reach the VM yet: $(tail -n 1 "$DIR/ssh-error")"
    ;;
  esac
  [ "$stuck" -lt 40 ] || die 'Giving up.'
  sleep "$POLL"
done

# The first move can cross disks and fail halfway. The second is a rename, which
# replaces the old file whole, or a symlink instead of the file it points to.
mv -f "$DIR/part" "$OUT.part"
mv -f "$OUT.part" "$OUT"
say "Saved $OUT ($(wc -c <"$OUT" | tr -d ' ') bytes)"
destroy
