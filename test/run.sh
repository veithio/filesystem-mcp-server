#!/bin/sh
# Builds nothing: runs the round-trip checks against an image (default: the local tag below).
# Usage: test/run.sh [image]
set -eu
IMAGE="${1:-filesystem-mcp-server:test}"
NET=fsmcp-test-$$; VOL=fsmcp-share-$$
cleanup() { docker rm -f fs-under-test >/dev/null 2>&1 || true; docker network rm "$NET" >/dev/null 2>&1 || true; docker volume rm "$VOL" >/dev/null 2>&1 || true; }
trap cleanup EXIT
docker network create "$NET" >/dev/null
docker volume create "$VOL" >/dev/null
docker run --rm -v "$VOL:/s" alpine sh -c 'mkdir -p /s/inside && chown -R 1000:1000 /s'
# the restrictions it runs under in production: read-only root, no capabilities, uid 1000 (image default)
docker run -d --name fs-under-test --network "$NET" --read-only --cap-drop ALL --tmpfs /tmp \
  -v "$VOL:/projects/share" "$IMAGE" /projects/share/inside /proc/1 >/dev/null
for i in $(seq 1 30); do docker logs fs-under-test 2>&1 | grep -q "running on Streamable HTTP" && break; sleep 1; done
docker run --rm --network "$NET" -v "$VOL:/share" -v "$(pwd)/test/roundtrip.mjs:/rt.mjs:ro" node:24-alpine node /rt.mjs | tee /tmp/fsmcp-result.txt
! grep -q "^FAIL" /tmp/fsmcp-result.txt
