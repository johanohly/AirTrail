#!/bin/bash

readonly DIRECTORY='./airtrail'

check_requirements() {
  if ! command -v curl &> /dev/null; then
    echo "curl is required to download files. Please install curl and try again."
    exit 1
  fi
  if ! docker compose version &> /dev/null; then
    echo "Docker Compose v2 is required (the 'docker compose' command). See https://docs.docker.com/compose/install/"
    exit 1
  fi
  if ! docker ps &> /dev/null; then
    echo "Docker is not running, or you do not have permission to use it. Fix that and try again."
    exit 1
  fi
}

# Postgres keeps the password it was first started with, so never replace an
# existing .env or start an existing database with a new password.
check_existing_install() {
  if [ -e "$DIRECTORY/.env" ]; then
    cat <<EOF
$DIRECTORY/.env already exists, so nothing was changed.
- To start AirTrail, run: cd $DIRECTORY && docker compose up -d
- To update it, see https://airtrail.johan.ohly.dk/docs/install/updating
- If it does not start, check $DIRECTORY/.env: ORIGIN must start with http:// or
  https://, and DB_PASSWORD must not be empty and must match the one in DB_URL.
  See also https://airtrail.johan.ohly.dk/docs/administration/troubleshooting
EOF
    exit 1
  fi

  if docker volume inspect airtrail_db_data &> /dev/null; then
    cat <<EOF
Docker still has the database of an earlier AirTrail installation, in the volume
airtrail_db_data. It only opens with the password from that installation's .env.
- To keep its data, run AirTrail from the directory with that .env.
- To delete its data and start over, run this, then run this script again:
  docker rm -f airtrail airtrail_db; docker volume rm airtrail_db_data
EOF
    exit 1
  fi
}

prompt_origin() {
  local -r url='^https?://([A-Za-z0-9._-]+|\[[0-9A-Fa-f:]+\])(:[0-9]{1,5})?/?$'
  ORIGIN=''
  until [[ "$ORIGIN" =~ $url ]]; do
    [ -z "$ORIGIN" ] || echo "Please enter the full URL, including http:// or https:// but without a path."
    read -r -p "Enter the full URL you will open AirTrail at, such as http://192.168.1.10:3000 (default: http://localhost:3000): " ORIGIN
    ORIGIN="${ORIGIN:-http://localhost:3000}"
  done
}

download() {
  local -r source="$1" target="$2"
  echo "Downloading $source..."
  if ! curl -fsSL "https://raw.githubusercontent.com/JohanOhly/AirTrail/main/$source" -o "$target"; then
    echo "Failed to download $source. Please try again."
    exit 1
  fi
}

generate_random_password() {
  # In a UTF-8 locale, tr on macOS stops at the first invalid byte.
  LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 16
}

# DB_URL embeds the password, so both must change together or the app cannot
# connect to the database it just initialised. The next run leaves .env alone,
# so it must only appear once it is complete.
write_env() {
  local -r password="$(generate_random_password)"
  local -r tmp="$(mktemp ./.env.XXXXXX)"
  if ! sed -e "s|^DB_PASSWORD=.*$|DB_PASSWORD=$password|" \
    -e "s|^DB_URL=.*$|DB_URL=postgres://airtrail:$password@db:5432/airtrail|" \
    -e "s|^ORIGIN=.*$|ORIGIN=$ORIGIN|" ./.env.example >"$tmp" ||
    ! mv "$tmp" ./.env; then
    echo "Failed to write $DIRECTORY/.env."
    exit 1
  fi
}

run_docker_compose() {
  echo "Running docker compose..."
  if ! docker compose up --remove-orphans -d; then
    echo "Failed to run docker compose. Fix the problem above, then run: cd $DIRECTORY && docker compose up -d"
    exit 1
  fi
}

main() {
  echo "Starting installation..."

  check_requirements
  check_existing_install
  prompt_origin

  mkdir -p "$DIRECTORY" && cd "$DIRECTORY" || exit 1
  download docker/production/compose.yml ./docker-compose.yml
  download .env.example ./.env.example
  write_env

  run_docker_compose

  cat <<EOF
---
AirTrail has been deployed successfully!
Open $ORIGIN to finish setup.
Next steps: https://airtrail.johan.ohly.dk/docs/install/post-installation
EOF
}

main
