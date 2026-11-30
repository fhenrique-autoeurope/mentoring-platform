# DEVELOPMENT IMAGE ONLY. Runs the Vite dev server. Do not use it for production.
FROM node:22.23.5-alpine3.24

LABEL org.opencontainers.image.title="mentoring-platform-frontend-dev" \
      org.opencontainers.image.description="Local development image for the Vue/Vite frontend. Not for production."

# Run as a non-root user whose UID/GID can match the host user on Linux (see README).
ARG UID=1000
ARG GID=1000
RUN deluser --remove-home node \
    && (getent group "$GID" >/dev/null || addgroup -g "$GID" app) \
    && adduser -D -u "$UID" -G "$(getent group "$GID" | cut -d: -f1)" -h /home/app app \
    && mkdir -p /app/node_modules \
    && chown -R "$UID:$GID" /app

WORKDIR /app
USER app

# Dependencies go in their own cached layer: it is rebuilt only when package-lock.json changes.
# Compose mounts the `frontend_node_modules` volume on node_modules/; a new volume is filled from this layer.
COPY --chown=app package.json package-lock.json ./
RUN npm ci --no-audit --no-fund \
    && sha1sum package-lock.json > node_modules/.package-lock.sha1

COPY --chown=app docker-entrypoint.sh /usr/local/bin/frontend-entrypoint.sh

EXPOSE 5173

ENTRYPOINT ["/bin/sh", "/usr/local/bin/frontend-entrypoint.sh"]
CMD ["npm", "run", "dev"]
