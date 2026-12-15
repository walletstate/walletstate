#!/usr/bin/env bash
# Builds the server and web images for every release platform without pushing them.
set -euo pipefail

cd "$(dirname "$0")/.."
sbt -batch "server/Docker/stage" >/dev/null
stage=$(find target -type d -path "*/scala-*/server/docker/stage" | head -1)

docker buildx build --platform linux/amd64,linux/arm64 "$stage"
echo "ok: image builds for linux/amd64 and linux/arm64"

docker buildx build --platform linux/amd64,linux/arm64 -f web/Dockerfile .
echo "ok: web image builds for linux/amd64 and linux/arm64"
