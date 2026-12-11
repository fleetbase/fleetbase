# Fleetbase Scripts

This directory contains project-level utilities for local development and setup. Run all commands from the repository root unless a command says otherwise.

## `package-linker.mjs`

`flb-package-linker` manages local Fleetbase package links for extension development. It updates the Console npm manifest, API Composer repositories, and Console pnpm workspace settings so linked extension packages and shared Ember packages resolve from `packages/*`.

Use this when working on an extension such as FleetOps and you need local changes from `packages/fleetops`, `packages/ember-ui`, `packages/ember-core`, or `packages/fleetops-data` to show up in the host app.

The linker only treats a package as a Fleetbase extension when either:

- its `package.json` has `fleetbase-extension` in `keywords`
- it has an `extension.json` manifest

The only non-extension packages supported for shared dependency linking are `@fleetbase/ember-core`, `@fleetbase/ember-ui`, `@fleetbase/fleetops-data`, and the backend-only `fleetbase/core-api`.

### Install as a Global CLI

The CLI's `package.json` is in this directory (the repository root has none), so link it from here:

```sh
cd scripts
npm link
```

After that, use:

```sh
flb-package-linker --help
flb-package-linker status
```

Without global linking, run the script directly:

```sh
node scripts/package-linker.mjs status
```

### Common Commands

List packages discovered under `packages/*`:

```sh
flb-package-linker list
```

Show currently linked packages and shared dependency resolution:

```sh
flb-package-linker status
```

Check for missing local symlinks or duplicate Fleetbase package versions in `console/pnpm-lock.yaml`:

```sh
flb-package-linker doctor
```

Preview FleetOps linking without changing files:

```sh
flb-package-linker enable fleetops --shared ember-core ember-ui fleetops-data --dry-run
```

Enable FleetOps local development links:

```sh
flb-package-linker enable fleetops --shared ember-core ember-ui fleetops-data
flb-package-linker install
```

Enable multiple extensions at once:

```sh
flb-package-linker enable fleetops pallet --shared ember-core ember-ui fleetops-data
flb-package-linker install
```

Run the install/update step for specific extensions:

```sh
flb-package-linker install fleetops pallet
```

Preview the install/update commands without running them:

```sh
flb-package-linker install --dry-run
```

Reset all local development links managed by the linker:

```sh
flb-package-linker reset
flb-package-linker install
```

Preview a full reset without changing files:

```sh
flb-package-linker reset --dry-run
```

Enable only a shared frontend package:

```sh
flb-package-linker enable-shared ember-ui
flb-package-linker install
```

Enable the backend-only Core API package:

```sh
flb-package-linker enable-shared core-api
flb-package-linker install core-api
```

Disable local links and restore saved registry ranges (a dependency the linker added, because the host did not have it before, is removed instead):

```sh
flb-package-linker disable fleetops pallet
flb-package-linker disable-shared ember-core ember-ui fleetops-data core-api
flb-package-linker install fleetops pallet core-api
```

Run installs automatically after enabling:

```sh
flb-package-linker enable fleetops --shared ember-core ember-ui fleetops-data --install
```

### What It Changes

Depending on the command, `flb-package-linker` may update:

- `console/package.json`
- `console/pnpm-workspace.yaml`
- `console/.npmrc`
- `api/composer.json` (core packages: `core-api`, `registry-bridge`, and anything core's `composer.json` still requires)
- `api/extensions/composer.json` (every other extension backend, when the extensions manifest exists; see `api/extensions/README.md`)
- `.fleetbase-dev-links.json`

The `.fleetbase-dev-links.json` file stores original dependency ranges, whether a dependency was there before the link, and the Composer project each backend was linked in, so links can be reversed. It is ignored by git.

Path repositories are relative to the project they are written to: `../packages/<pkg>` in `api/composer.json`, `../../packages/<pkg>` in `api/extensions/composer.json`. `install` and the printed next steps run `composer update` in each project that has linked packages; in `api/extensions` it also updates `fleetbase/core-platform`, so a core-api link is picked up.

For pnpm, the linker moves non-auth `public-hoist-pattern[]` settings from `console/.npmrc` into `console/pnpm-workspace.yaml`, keeps registry auth in `.npmrc`, and sets workspace linking options for local shared packages.

## `docker-install.sh`

`docker-install.sh` is the interactive Fleetbase Docker setup wizard. It checks required local tools, asks for core environment settings, generates local configuration, and guides Docker Compose setup.

Run the interactive wizard:

```sh
bash scripts/docker-install.sh
```

Run with defaults for non-interactive environments:

```sh
bash scripts/docker-install.sh --non-interactive
```

The script expects Docker, Docker Compose v2, git, and OpenSSL to be available. It warns when common Fleetbase ports are already in use but does not treat that as a hard failure.

It runs on Linux, on macOS's stock `/bin/bash` 3.2, and on Windows in Git Bash. It also creates an empty `api/.env` (bind-mounted by `docker-compose.yml`) when one does not exist. If an earlier `docker compose up` ran without it, Docker left an empty directory there: the installer removes it and recreates the containers that mounted it.

## Validation

Check the package linker script:

```sh
node --check scripts/package-linker.mjs
node --test scripts/package-linker.test.mjs
```

Check shell syntax for the Docker installer:

```sh
bash -n scripts/docker-install.sh
```
