# Local Docker setup

This guide starts Fleetbase core and Fleet-Ops on a local machine with Docker Compose. It uses the repository's installer to generate local configuration, create the databases, run migrations, and start all services.

## Prerequisites

- Git
- Docker Engine or Docker Desktop with Docker Compose v2
- OpenSSL
- At least 4 GB of RAM available to Docker

Check the required tools:

```bash
git --version
docker version
docker compose version
openssl version
```

The default configuration uses these host ports:

| Port | Service |
| --- | --- |
| `4200` | Fleetbase Console |
| `8000` | Fleetbase API |
| `3306` | MySQL |
| `38000` | SocketCluster |

Make sure these ports are free before installing.

## 1. Clone the repository

```bash
git clone https://github.com/Eyobyb/swift-dispatch.git
cd swift-dispatch
```

## 2. Generate the environment configuration

Run the interactive installer from the repository root:

```bash
bash scripts/docker-install.sh
```

For a local development install, accept the default host (`localhost`), choose the `development` environment, and select the bundled Docker MySQL database. The remaining prompts cover mail, file storage, CORS, and optional third-party services. The safe local defaults use log mail and local file storage; external credentials are not required to boot the stack.

For a non-interactive install with those defaults:

```bash
bash scripts/docker-install.sh --non-interactive
```

The installer performs all of the following:

1. Checks Docker, Compose, Git, OpenSSL, and the default ports.
2. Generates random database credentials, a Laravel `APP_KEY`, and a socket authentication key.
3. Writes the local configuration files described below.
4. Starts the Compose services and waits for MySQL.
5. Grants the application database user the privileges needed by Fleetbase.
6. Runs `./deploy.sh` in the application container to provision and migrate the databases.
7. Restarts the services with the completed configuration.

For an interactive install, create the first administrator account when prompted. Otherwise, complete onboarding in the Console after the stack starts.

### Environment files

The installer manages three different configuration locations:

| File | Purpose |
| --- | --- |
| `.env` | Compose interpolation for socket authentication and the API's socket publisher origin. |
| `docker-compose.override.yml` | Local service configuration, including generated database credentials, `APP_KEY`, mail, storage, and Console/API URLs. Values here are passed to `application`, `queue`, and `scheduler`. |
| `api/.env` | Additional API-only overrides. The installer creates this file with comments because Compose bind-mounts it into the application container. Values in `docker-compose.override.yml` take precedence. |

The installer also updates `console/fleetbase.config.json` and `console/environments/.env.development` with the local API and socket addresses.

Do not commit `.env`, `api/.env`, `docker-compose.override.yml`, generated credentials, or API keys. Keep real third-party credentials out of tracked files. `api/.env.example` is a reference for direct API development, not a substitute for running the Docker installer.

To change the generated local configuration later, edit `docker-compose.override.yml` or the relevant API override and then recreate the affected services:

```bash
docker compose up -d
```

## 3. Start and inspect the services

The installer starts the stack automatically. After a reboot or after stopping it, start it again with:

```bash
docker compose up -d
```

Inspect service status:

```bash
docker compose ps
```

The stack includes MySQL, Redis, the Fleetbase API, queue worker, scheduler, SocketCluster, Console, and the API web proxy. Fleet-Ops is bundled in the API and Console images; it does not run as a separate container.

Follow the logs if a service is still starting:

```bash
docker compose logs -f application console queue scheduler
```

## 4. Verify Fleetbase and Fleet-Ops

### API health

From the repository root, run:

```bash
curl --fail --silent http://localhost:8000/
curl --fail --silent http://localhost:8000/health
```

The root endpoint returns a JSON payload containing `"message":"Fleetbase API"`. The health endpoint returns a JSON payload containing `"status":"ok"`. Both commands must exit successfully.

You can also check that the Fleet-Ops API package is installed and its routes are registered:

```bash
docker compose exec -T application composer show fleetbase/fleetops-api
docker compose exec -T application php artisan route:list --path=fleet-ops
```

### Console and Fleet-Ops

Check that the Console serves its application shell:

```bash
curl --fail --silent --output /dev/null http://localhost:4200/
```

Open <http://localhost:4200> in a browser. Create the first administrator account and organization if you did not create an account during installation. After signing in, confirm that the Console loads without an error page and that **Fleet-Ops** is available in the navigation.

## 5. Next steps

- **External businesses and apps** — submitting delivery orders over the REST API and receiving signed webhooks: [open-api-webhooks.md](open-api-webhooks.md).
- **Drivers (Navigator app)** — connecting the driver app to this stack, ad-hoc offers, live tracking and proof of delivery: [navigator-driver-pod.md](navigator-driver-pod.md).

## 6. Stop or restart the local stack

Stop the services without deleting their data:

```bash
docker compose stop
```

Start them again:

```bash
docker compose start
```

To recreate services after a Compose configuration change:

```bash
docker compose up -d
```

## Troubleshooting

### A port is already in use

Stop the conflicting local service or change the corresponding host port in `docker-compose.override.yml`, then run `docker compose up -d` again. Update the API and Console URLs together if you change either application port.

### `api/.env` is a directory

Running Compose before the installer can make Docker create `api/.env` as a directory. Stop the stack, remove only that empty directory, and rerun the installer:

```bash
docker compose down
rmdir api/.env
bash scripts/docker-install.sh
```

If the directory is not empty, inspect it first rather than deleting it.

### The API or Console is not ready

Check container state and recent logs:

```bash
docker compose ps
docker compose logs --tail=100 application database console queue
```

The first install can take several minutes while images download, the Console image builds, and migrations run. Do not rerun the installer while another installation is still in progress.

### Reset all local data

This permanently deletes the Compose containers and the named extension volume. The bind-mounted MySQL files under `docker/database/mysql` must be removed separately if you intentionally want a completely fresh database. Do not do this on a machine with data you need to keep.

```bash
docker compose down --volumes
```

After a deliberate reset, run the installer again to provision a fresh local environment.
