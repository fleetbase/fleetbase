# Builds the console for this server's addresses. A production console reads its API host at build
# time, so it's built here rather than pulled ready-made. The builder image is the release's console
# source with its dependencies installed, so nothing is fetched from npm or GitHub. Compose passes the
# images (pinned by digest in a Gantry install) and the addresses from stack.env.
ARG CONSOLE_BUILDER
ARG CONSOLE_IMAGE

FROM ${CONSOLE_BUILDER} AS build
ARG API_HOST
ARG SOCKETCLUSTER_HOST
ARG SOCKETCLUSTER_PORT=443
ENV API_HOST=${API_HOST} \
    API_SECURE=true \
    SOCKETCLUSTER_HOST=${SOCKETCLUSTER_HOST} \
    SOCKETCLUSTER_PORT=${SOCKETCLUSTER_PORT} \
    SOCKETCLUSTER_PATH=/socketcluster/ \
    SOCKETCLUSTER_SECURE=true \
    NODE_OPTIONS=--max-old-space-size=3072
RUN test -n "$API_HOST" || { echo "API_HOST is required" >&2; exit 1; }
WORKDIR /console
RUN pnpm build --environment production

FROM ${CONSOLE_IMAGE}
RUN rm -rf /usr/share/nginx/html/*
COPY --from=build /console/dist /usr/share/nginx/html
