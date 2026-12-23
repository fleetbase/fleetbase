# The console, built for production from the linked packages (context: the build tree).
FROM node:22.22.0-alpine3.22 AS builder
RUN apk add --no-cache git && npm install -g pnpm@11.0.9
WORKDIR /app/console
COPY packages /app/packages
COPY console /app/console
RUN --mount=type=cache,target=/root/.local/share/pnpm/store pnpm install --no-frozen-lockfile
ARG API_HOST
ARG SOCKET_HOST
RUN printf 'API_HOST=%s\nAPI_NAMESPACE=int/v1\nAPI_SECURE=true\nSOCKETCLUSTER_PATH=/socketcluster/\nSOCKETCLUSTER_HOST=%s\nSOCKETCLUSTER_SECURE=true\nSOCKETCLUSTER_PORT=443\nOSRM_HOST=https://router.project-osrm.org\nEXTENSIONS=@fleetbase/billing-engine,@fleetbase/internals-engine\n' "$API_HOST" "$SOCKET_HOST" > environments/.env.production \
 && FLEETBASE_HOST_MODULES=1 NODE_OPTIONS=--max-old-space-size=6144 pnpm build --environment production \
 && node scripts/precompress-assets.mjs dist

FROM nginx:alpine
COPY --from=builder /app/console/dist /usr/share/nginx/html
COPY console/nginx.conf /etc/nginx/conf.d/default.conf
RUN printf 'User-agent: *\nDisallow: /\n' > /usr/share/nginx/html/robots.txt
EXPOSE 4200
