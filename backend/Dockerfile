# DEVELOPMENT IMAGE ONLY. Runs `php artisan serve` with APP_DEBUG on.
# Do not use it for production.
FROM php:8.4.28-cli-alpine3.24

LABEL org.opencontainers.image.title="mentoring-platform-backend-dev" \
      org.opencontainers.image.description="Local development image for the Laravel backend. Not for production."

# The app runs as a non-root user. Match the host user's UID/GID on Linux
# (see README) so files created in the bind mount belong to the developer.
ARG UID=1000
ARG GID=1000

RUN apk add --no-cache git unzip sqlite \
    # pdo_sqlite and sqlite3 are compiled into the official PHP image; fail the build if not.
    && php -r 'foreach (["pdo_sqlite", "sqlite3"] as $e) { if (!extension_loaded($e)) { fwrite(STDERR, "missing $e\n"); exit(1); } }' \
    && (getent group "$GID" >/dev/null || addgroup -g "$GID" app) \
    && adduser -D -u "$UID" -G "$(getent group "$GID" | cut -d: -f1)" -h /home/app app \
    && mkdir -p /var/www/html/vendor /data \
    && chown -R "$UID:$GID" /var/www/html /data

COPY --from=composer:2.11.3 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www/html
USER app

# Dependencies go in their own cached layer: it is rebuilt only when composer.json/lock change.
# Compose mounts the `backend_vendor` volume on vendor/; a new volume is filled from this layer.
COPY --chown=app composer.json composer.lock ./
RUN composer install --no-interaction --prefer-dist --no-scripts --no-autoloader \
    && sha1sum composer.lock > vendor/.composer-lock.sha1

COPY --chown=app docker/entrypoint.sh /usr/local/bin/entrypoint.sh

EXPOSE 8000

ENTRYPOINT ["/bin/sh", "/usr/local/bin/entrypoint.sh"]
CMD ["php", "artisan", "serve", "--host=0.0.0.0", "--port=8000"]
