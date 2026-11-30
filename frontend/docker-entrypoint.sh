#!/bin/sh
# Development entrypoint for the frontend container.
set -e

cd /app

# node_modules/ is a named volume filled from the image. Re-install with `npm ci`
# (which never rewrites the lockfile) only when package-lock.json changed.
if [ ! -f node_modules/.package-lock.sha1 ] || ! sha1sum -c -s node_modules/.package-lock.sha1 2>/dev/null; then
  echo "package-lock.json changed: running npm ci"
  # npm ci deletes node_modules/ itself, which fails on a mount point, so empty it first.
  find node_modules -mindepth 1 -maxdepth 1 -exec rm -rf {} +
  npm ci --no-audit --no-fund
  sha1sum package-lock.json > node_modules/.package-lock.sha1
fi

exec "$@"
