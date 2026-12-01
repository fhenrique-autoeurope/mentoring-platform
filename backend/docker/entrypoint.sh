#!/bin/sh
# Development entrypoint for the backend container.
set -e

cd /var/www/html

# vendor/ is a named volume filled from the image. Re-install only when composer.lock
# changed since the last install (for example after pulling a new dependency).
if [ ! -f vendor/.composer-lock.sha1 ] || ! sha1sum -c -s vendor/.composer-lock.sha1 2>/dev/null; then
  echo "composer.lock changed: running composer install"
  composer install --no-interaction --prefer-dist --no-scripts
  sha1sum composer.lock > vendor/.composer-lock.sha1
fi
# Build the autoloader (and package manifest, via composer scripts) against the mounted app code.
composer dump-autoload --no-interaction --quiet

# Create a local .env from the example on first run.
if [ ! -f .env ]; then
  cp .env.example .env
fi

if ! grep -q '^APP_KEY=base64:' .env; then
  php artisan key:generate --force
fi

# `php artisan serve` only passes a few env vars to the web server process and
# reads the rest from .env. Write DB_DATABASE into .env so HTTP requests, artisan
# commands and migrations all use the same SQLite file in the sqlite_data volume.
DB_FILE="${DB_DATABASE:-/data/database.sqlite}"
if grep -q '^DB_DATABASE=' .env; then
  sed -i "s|^DB_DATABASE=.*|DB_DATABASE=${DB_FILE}|" .env
else
  printf '\nDB_DATABASE=%s\n' "$DB_FILE" >> .env
fi

# Same for TRUSTED_PROXIES: php -S does not see the compose env var, so pass it via .env.
if [ -n "${TRUSTED_PROXIES:-}" ]; then
  if grep -q '^TRUSTED_PROXIES=' .env; then
    sed -i "s|^TRUSTED_PROXIES=.*|TRUSTED_PROXIES=${TRUSTED_PROXIES}|" .env
  else
    printf 'TRUSTED_PROXIES=%s\n' "$TRUSTED_PROXIES" >> .env
  fi
fi

mkdir -p "$(dirname "$DB_FILE")"
[ -f "$DB_FILE" ] || touch "$DB_FILE"

php artisan config:clear >/dev/null
php artisan migrate --force

exec "$@"
