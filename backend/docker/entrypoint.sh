#!/bin/sh
set -e

cd /var/www/html

# Install PHP dependencies on first run (vendor/ lives in the bind mount).
if [ ! -f vendor/autoload.php ]; then
  composer install --no-interaction --prefer-dist
fi

# Create a local .env from the example on first run.
if [ ! -f .env ]; then
  cp .env.example .env
fi

if ! grep -q '^APP_KEY=base64:' .env; then
  php artisan key:generate --force
fi

# SQLite file lives in the named volume mounted at /data.
DB_FILE="${DB_DATABASE:-/data/database.sqlite}"
mkdir -p "$(dirname "$DB_FILE")"
[ -f "$DB_FILE" ] || touch "$DB_FILE"

php artisan migrate --force

exec "$@"
