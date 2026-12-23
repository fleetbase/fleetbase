# syntax = docker/dockerfile:1.2
# Base stage
# laravel/octane sets a minimum FrankenPHP version and enforces it at startup, so this tag and the
# Octane range in api/composer.json move together. The build fails below when they don't match.
# Pin the PHP patch in the tag (php8.4.29, not php8.4). A FrankenPHP version's tags stop being rebuilt
# once the next version ships, so a tag without the PHP patch silently stays on an old PHP: 1.13.2 sat on
# 8.4.27 after 8.4.28's critical fixes. 1.14.2 also carries FrankenPHP's own security fixes since 1.13.2.
# When PHP ships a security release, move this tag and the version check below together.
# PHP 8.4, not 8.2: the only APNs dependency chain without security advisories
# (laravel-notification-channels/apn 6, edamov/pushok 0.19, web-token/jwt-library 4) needs it.
FROM dunglas/frankenphp:1.14.2-php8.4.29-bookworm AS base

# Install packages
# default-mysql-client provides mysqldump (MariaDB's), which db:backup runs. Without it every
# backup failed; the old command hid that and uploaded empty 20-byte gzip files.
RUN apt-get update && apt-get install -y git bind9-utils mycli default-mysql-client nodejs npm nano uuid-runtime \
  && mkdir -p /root/.ssh \
  && ssh-keyscan github.com >> /root/.ssh/known_hosts

# Install PHP Extensions
# PECL sometimes answers "No releases available" for a package it does have; the v0.8.0 image
# build failed on exactly that for apcu. Retry with a growing delay rather than fail the release.
# install-php-extensions skips modules that are already installed, so a retry only redoes what
# failed. geos is built from source below instead.
# redis is pinned: install-php-extensions turns on 6.4.0's phpser serializer, whose header is not
# there ("Cannot find php_phpser_api.h"), and PECL offers 6.4.0 on some requests and 6.3.0 on others.
RUN set -u; \
  for attempt in 1 2 3 4; do \
    if install-php-extensions \
      pdo_mysql \
      gd \
      bcmath \
      redis-6.3.0 \
      intl \
      zip \
      gmp \
      apcu \
      opcache \
      memcached \
      imagick \
      sockets \
      pcntl \
      xdebug \
      @composer; then \
      exit 0; \
    fi; \
    if [ "$attempt" -eq 4 ]; then \
      echo "install-php-extensions failed after $attempt attempts" >&2; \
      exit 1; \
    fi; \
    delay=$((attempt * 20)); \
    echo "install-php-extensions failed (attempt $attempt of 4); retrying in ${delay}s" >&2; \
    sleep "$delay"; \
  done

# Install build dependencies for GEOS
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       pkg-config \
       libgeos-dev \
       libgeos++-dev \
       autoconf \
       build-essential \
       unzip \
    && rm -rf /var/lib/apt/lists/*

# Download, extract, compile, and enable the php-geos extension
RUN curl -fsSL -o php-geos.zip \
      https://github.com/libgeos/php-geos/archive/dfe1ab17b0f155cc315bc13c75689371676e02e1.zip \
    && unzip php-geos.zip \
    && rm php-geos.zip \
    && cd php-geos-* \
    && ./autogen.sh \
    && ./configure \
    && make -j"$(nproc)" install \
    && docker-php-ext-enable geos \
    && cd .. \
    && rm -rf php-geos-*

# Update PHP configurations
# post_max_size is bounded (it was 0, unlimited) and session upload progress is off: both narrow the
# PHP2Shell attack paths (https://www.php.net/archive/2026.php#2026-10-21-5). The version check fails
# the build if the base image ships a PHP 8.4 older than the latest security release (8.4.29).
RUN sed -e 's/^expose_php.*/expose_php = Off/' "$PHP_INI_DIR/php.ini-production" > "$PHP_INI_DIR/php.ini" \
  && sed -i -e 's/^upload_max_filesize.*/upload_max_filesize = 600M/' -e 's/^post_max_size.*/post_max_size = 610M/' \
  -e 's/^memory_limit.*/memory_limit = 600M/' "$PHP_INI_DIR/php.ini" \
  && printf 'session.upload_progress.enabled = 0\n' > "$PHP_INI_DIR/conf.d/zz-fleetbase-security.ini" \
  && php -r 'if (version_compare(PHP_VERSION, "8.4.29", "<")) { fwrite(STDERR, "PHP " . PHP_VERSION . " misses security fixes; need 8.4.29+\n"); exit(1); }' \
  && php -r 'if (ini_get("session.upload_progress.enabled")) { fwrite(STDERR, "session.upload_progress.enabled is still on\n"); exit(1); }'

# Install global node modules
RUN npm install -g chokidar pnpm ember-cli npm-cli-login

# Install ssm-parent
COPY --from=ghcr.io/springload/ssm-parent:1.8 /usr/bin/ssm-parent /sbin/ssm-parent

# Create the pnpm directory and set the PNPM_HOME environment variable
RUN mkdir -p ~/.pnpm
ENV PNPM_HOME=/root/.pnpm

# Add the pnpm global bin to the PATH
ENV PATH=/root/.pnpm/bin:$PATH

# Set some build ENV variables
ENV LOG_CHANNEL=stdout
ENV CACHE_DRIVER=null
ENV BROADCAST_DRIVER=socketcluster
ENV QUEUE_CONNECTION=redis
ENV CADDYFILE_PATH=/fleetbase/Caddyfile
ENV CONSOLE_PATH=/fleetbase/console
ENV OCTANE_SERVER=frankenphp
# Xdebug is installed for coverage runs, which set XDEBUG_MODE=coverage themselves. Left at
# its "develop" default it roughly doubled every request's time and disabled the OPcache
# JIT in every image built from here, production included.
ENV XDEBUG_MODE=off
ENV FLEETBASE_VERSION=0.10.0

# Set environment
ARG ENVIRONMENT=production
ENV APP_ENV=$ENVIRONMENT

# Setup github auth
ARG GITHUB_AUTH_KEY

# Copy Caddyfile
COPY --chown=www-data:www-data ./Caddyfile $CADDYFILE_PATH

# Create /fleetbase directory and set correct permissions
RUN mkdir -p /fleetbase/api && mkdir -p /fleetbase/console && chown -R www-data:www-data /fleetbase

# Generate and store a UUID in .fleetbase-id
RUN uuidgen > /fleetbase/api/.fleetbase-id

# Export the same ID as an environment variable for use in the container
RUN export FLEETBASE_INSTANCE_ID=$(cat /fleetbase/api/.fleetbase-id) && \
    echo "FLEETBASE_INSTANCE_ID=$FLEETBASE_INSTANCE_ID" >> /etc/environment

# Set working directory
WORKDIR /fleetbase/api

# If GITHUB_AUTH_KEY is provided, create auth.json with it
RUN if [ -n "$GITHUB_AUTH_KEY" ]; then echo "{\"github-oauth\": {\"github.com\": \"$GITHUB_AUTH_KEY\"}}" > auth.json; fi

# Prepare composer cache directory
RUN mkdir -p /var/www/.cache/composer && chown -R www-data:www-data /var/www/.cache/composer

# Optimize Composer Dependency Installation
COPY --chown=www-data:www-data ./api/composer.json ./api/composer.lock /fleetbase/api/

# Pre-install Composer dependencies
RUN su www-data -s /bin/sh -c "composer install --no-scripts --optimize-autoloader --no-dev --no-cache"

# Fail the build if this image's FrankenPHP is older than the installed Octane requires. Octane would
# otherwise delete the binary on startup and every app container would exit 127.
# See docker/scripts/assert-frankenphp-version.php.
RUN --mount=type=bind,source=docker/scripts/assert-frankenphp-version.php,target=/tmp/assert-frankenphp-version.php \
  php /tmp/assert-frankenphp-version.php /fleetbase/api/vendor/autoload.php

# Install the extensions (api/extensions, a Composer project of its own; see api/extensions/README.md).
# extensions-core-platform.php first describes the packages core just installed as fleetbase/core-platform,
# so this installs only what the extensions add. Its own layer: changing core code does not reinstall them.
COPY --chown=www-data:www-data ./api/extensions/composer.json ./api/extensions/composer.lock /fleetbase/api/extensions/
COPY --chown=www-data:www-data ./api/scripts/extensions-core-platform.php /fleetbase/api/scripts/
COPY --chown=www-data:www-data ./api/app/Support/Extensions/CorePlatform.php /fleetbase/api/app/Support/Extensions/
# Credentials for this install (docker/scripts/extensions-composer-auth.php): core's GitHub token, which Composer
# would not read from another project's auth.json, and the build secret `registry_token` as a bearer token for
# the Registry Service, which private and paid extensions need. REGISTRY_SERVICE_URL names another registry
# than registry.fleetbase.io. The token is mounted for this step only and is not kept in a layer.
ARG REGISTRY_SERVICE_URL=
RUN --mount=type=secret,id=registry_token,mode=0444,required=false \
    --mount=type=bind,source=docker/scripts/extensions-composer-auth.php,target=/tmp/extensions-composer-auth.php \
  su www-data -s /bin/sh -c 'auth="$(php /tmp/extensions-composer-auth.php)" || exit 1; if [ -n "$auth" ]; then export COMPOSER_AUTH="$auth"; fi; php scripts/extensions-core-platform.php && composer install --working-dir=extensions --no-scripts --optimize-autoloader --no-dev --no-cache'

# Setup application
COPY --chown=www-data:www-data ./api /fleetbase/api

# Dump autoload
RUN su www-data -s /bin/sh -c "composer dumpautoload"

# Setup composer root directory
RUN mkdir -p /root/.composer
RUN mkdir -p /fleetbase/api/.composer && chown www-data:www-data /fleetbase/api/.composer

# Setup logging
RUN mkdir -p /fleetbase/api/storage/logs/ && touch /fleetbase/api/storage/logs/laravel-$(date +'%Y-%m-%d').log
RUN chown -R www-data:www-data /fleetbase/api/storage
RUN chmod -R 755 /fleetbase/api/storage

# Optional, for an image that ships its extensions (REGISTRY_PREINSTALLED_EXTENSIONS=true at runtime, see
# api/extensions/README.md): fetch the ready-built console files of the extensions api/extensions requires, so
# this API serves them as runtime engines and the console loads them without being rebuilt. Off by default.
# REGISTRY_SERVICE_URL (declared above) names another registry than registry.fleetbase.io. Free public
# extensions need no token; for private or paid ones pass the instance token as the build secret
# `registry_token`, the one the extensions install uses. --strict fails the build when an extension has no
# ready-built console files, rather than shipping an image without its console half.
ARG REGISTRY_FETCH_ENGINES=false
RUN --mount=type=secret,id=registry_token,mode=0444,required=false \
  if [ "$REGISTRY_FETCH_ENGINES" = "true" ]; then \
    if [ -z "$REGISTRY_SERVICE_URL" ]; then unset REGISTRY_SERVICE_URL; fi; \
    su www-data -s /bin/sh -c 'if [ -s /run/secrets/registry_token ]; then REGISTRY_INSTANCE_TOKEN="$(cat /run/secrets/registry_token)"; export REGISTRY_INSTANCE_TOKEN; fi; php artisan registry:fetch-engines --strict'; \
  fi

# A pristine copy of the extensions project, which start-api.sh seeds an empty api/extensions mount from.
RUN cp -a /fleetbase/api/extensions /fleetbase/api/extensions.dist

# Set permissions for deploy script
RUN chmod +x /fleetbase/api/deploy.sh

# Install go-crond
RUN curl -L https://github.com/webdevops/go-crond/releases/download/23.12.0/go-crond.linux.amd64 > /usr/local/bin/go-crond && chmod +x /usr/local/bin/go-crond
COPY docker/crontab ./crontab
RUN chmod 0600 ./crontab

# The API's start command: Octane, plus optionally extensions:sync and the registry installer's worker
# (docker/scripts/start-api.sh).
COPY docker/scripts/start-api.sh ./start-api.sh
RUN chmod 0755 ./start-api.sh

# Scheduler dev stage
FROM base AS scheduler-dev
ENTRYPOINT []
CMD ["go-crond", "--verbose", "root:./crontab"]

# Scheduler stage
FROM base AS scheduler
ENTRYPOINT ["/sbin/ssm-parent", "-c", ".ssm-parent.yaml", "run", "--"]
CMD ["go-crond", "--verbose", "root:./crontab"]

# Events stage
FROM base AS events
ENTRYPOINT ["/sbin/ssm-parent", "-c", ".ssm-parent.yaml", "run", "--", "docker-php-entrypoint"]
CMD ["php", "artisan", "queue:work"]

# Events stage
FROM base AS events-dev
ENTRYPOINT []
CMD ["php", "artisan", "queue:work"]

# Application dev stage
FROM base AS app-dev
ENTRYPOINT ["docker-php-entrypoint"]
CMD ["sh", "./start-api.sh", "--watch"]

# Application release stage
FROM base AS app-release
ENTRYPOINT ["docker-php-entrypoint"]
CMD ["sh", "./start-api.sh"]

# Application stage
FROM base AS app
ENTRYPOINT ["/sbin/ssm-parent", "-c", ".ssm-parent.yaml", "run", "--", "docker-php-entrypoint"]
CMD ["sh", "./start-api.sh"]
