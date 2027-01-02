#!/usr/bin/env bash
# Pushes static/airport-overlay.pmtiles as a data image, after a check.
#
#   scripts/data/publish-airport-overlay.sh TAG
#
# Needs the builder from `bun run docker:buildx:setup`.
# `latest` is what manual installs copy, so it never moves by itself.
set -euo pipefail
cd "$(dirname "$0")/../.."
image=johly/airtrail-airport-overlay
tag=${1:?usage: publish-airport-overlay.sh TAG}

bun scripts/data/check-airport-overlay.js static/airport-overlay.pmtiles --world
docker buildx build --builder airtrail-builder --platform linux/amd64,linux/arm64 \
  --file docker/airport-overlay.Dockerfile --push --tag "$image:$tag" .
echo "Pin $image:$tag with its digest in docker/Dockerfile."
echo "For manual installs: docker buildx imagetools create -t $image:latest $image:$tag"
