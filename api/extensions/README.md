# Installed extensions

This folder is a Composer project of its own. Its `composer.json` (the **extensions manifest**) and `composer.lock` list the extensions installed on this instance; core's packages, including the core modules Fleetbase ships with (FleetOps, Storefront, Ledger, Customer Portal, AI, Valhalla, VROOM), stay in `../composer.json` and are upgraded with core. A fresh install has an empty manifest. Each project has its own lock, and the extensions have their own `vendor/`.

- An upstream core upgrade changes only core's `composer.json` and `composer.lock`.
- Installing, updating or uninstalling an extension changes only the files here. The registry-bridge installer and `registry:install`/`registry:uninstall`/`registry:update` write here.

## How the two projects fit together

| | Core (`api/`) | Extensions (`api/extensions/`) |
|---|---|---|
| Lists | Laravel, `fleetbase/core-api`, `fleetbase/registry-bridge` and the core modules (FleetOps, Storefront, Ledger, Customer Portal, AI, Valhalla, VROOM) | Only what is installed on top: from the registry (`registry:install`, the console) or by hand |
| Vendor | `api/vendor` | `api/extensions/vendor` |
| Autoloader | registered first | registered after core's (`App\Support\Extensions\Extensions`, called from `bootstrap/app.php`) |
| Package discovery | both `installed.json` files are read (`App\Support\Extensions\ExtensionsPackageManifest`) | |

### fleetbase/core-platform

The extensions project requires `fleetbase/core-platform`, a metapackage generated into `core-platform/composer.json` (git-ignored). For every package core installed, it `provide`s that package at its installed version and `conflict`s with any other copy. As a result:

- Composer resolves extensions against core's own packages and installs only what core lacks. There is never a second Laravel or core-api.
- An extension that needs a core package at a version core doesn't have fails to resolve, and Composer's message names it.

`scripts/extensions-core-platform.php` writes the file. It runs on every core `composer install`/`update`/`dump-autoload` (core's `post-autoload-dump`) and in the Docker build.

It uses `provide` + `conflict` instead of `replace` because Composer 2.9+ blocks any package that replaces something with a security advisory. With `replace`, every extension install would fail while core has an advisory. Core's own `composer audit` reports those advisories.

## Common tasks

Install or remove an extension by hand (the installer does the same):

```bash
cd api/extensions
composer require fleetbase/samsara-api:^0.1   # or: composer remove fleetbase/samsara-api
```

After a core upgrade or a core `composer update`, re-resolve the extensions against the new core. Core's `post-update-cmd` and `post-install-cmd` run this for you, so a `composer update` and a `composer install` (after a `git pull` with a new `composer.lock`) both do it. It does nothing when the extensions lock already matches core:

```bash
php artisan extensions:sync           # --check resolves without writing anything
```

The manifest lists the Registry Service's Composer repository as `fleetbase-registry-service`, at `https://registry.fleetbase.io/composer`, so a package published there can be required by name. Free public packages need no token. An instance that uses another registry (`REGISTRY_SERVICE_URL`) has its own URL in that entry: the installer writes it on an install from the service, and so does `extensions:migrate-manifest`. To set it by hand, edit the `url` in `composer.json` (`composer config repositories.…` rewrites the whole `repositories` block as a list).

Composer asks this repository about every package it has to look up, so `composer require` and `composer update` here need the registry to be reachable. `composer install` from the lock file does not.

Paid packages need the instance token: `COMPOSER_AUTH='{"bearer": {"registry.fleetbase.io": "flbi_…"}}'`. The installer sets it for its own runs and never writes it to disk.

## Upgrading an instance installed before this folder existed

Those instances have their extensions in core's `composer.json`. After pulling or unpacking the new release, and **before** running `composer install` in `api/`, run this in a maintenance window:

```bash
php artisan extensions:migrate-manifest --dry-run   # shows what moves
php artisan extensions:migrate-manifest
```

It moves every package that requires `fleetbase/core-api` out of core, except core itself: core-api, registry-bridge and the core modules (`ExtensionsMigrateManifest::CORE_PACKAGES`). It moves them

- from core's `composer.json`, or
- left in `api/vendor` by an upgrade that replaced `composer.json`/`composer.lock` with the release's.

Each one goes into this manifest at the version installed now (`--keep-constraints` keeps core's version range instead). The command then removes them from core and installs them here.

It copies all four Composer files to `storage/app/extensions-migration/<time>/` first and puts them back if a step fails. Extra options: `--package=` moves another package (`name`, or `name:constraint` for one that is not installed), and `--keep=` leaves one in core.

- The manifest gets core's repositories, and its `fleetbase-registry-service` entry is set to this instance's registry, which replaces the v1 registry. A paid extension also needs the instance token in `COMPOSER_AUTH` (see above) when you run the command.
- An extension core installs from a path repository is not moved, and the command says so. To move it, list the repository in this manifest, with the path as seen from here, and pass `--package=`.
- If a run fails after core was reinstalled, the extensions that were only in `api/vendor` are gone from it. The command prints the `--package=name:version` options that move them on the next run, and saves the list as `moves.json` beside the copied files.

Afterwards run your usual deploy steps (`php artisan migrate`, `config:cache`, `octane:reload`).

## Docker

The image installs both projects:

1. core's `composer install`;
2. `extensions-core-platform.php`;
3. `composer install --working-dir=extensions`.

The extensions get their own layer, so a code change doesn't reinstall them. To keep extensions installed at runtime across image upgrades, put `api/extensions` on a volume. After an image upgrade, run `php artisan extensions:sync` so they resolve against the new core.

### An image that ships its extensions

Fleetbase Cloud, and any deployment whose containers cannot install at runtime, runs with `REGISTRY_PREINSTALLED_EXTENSIONS=true`: an install only records that an extension is switched on for an organization, so the image has to carry the extension. That takes two things, both in the API image and neither in the console:

1. List the extension's server package in this folder's `composer.json`, from the Registry Service's Composer repository (`fleetbase-registry-service`, above), and commit the lock file. The image build installs it (step 3 above).
2. Build the image with `REGISTRY_FETCH_ENGINES=true`. After the Composer install the build runs `php artisan registry:fetch-engines --strict`, which downloads the ready-built console files of every extension listed here, at its locked version, from the registry. The API serves them as runtime engines and the console loads them at boot.

```bash
REGISTRY_FETCH_ENGINES=true REGISTRY_TOKEN=flbi_… docker buildx bake -f docker-bake.hcl app
```

The console image stays stock: nothing is added to `console/package.json`, and upgrading an extension is a version change here and a new API image. The command needs registry-bridge 0.4.0 or later.

- `REGISTRY_SERVICE_URL` (a bake variable and build argument) names another registry than `https://registry.fleetbase.io`. It has to be the registry the `fleetbase-registry-service` repository in `composer.json` points at: the token is sent to that host only.
- Free public extensions need no token. Private and paid ones need a registry token, as the build secret `registry_token`: the instance token, or a personal token with the `install` scope from an organization that owns or holds a licence for them (`flb token create --scopes install`). With `docker buildx bake`, set it in the `REGISTRY_TOKEN` environment variable; with `docker build`, pass `--secret id=registry_token,env=REGISTRY_TOKEN`. The build uses it twice: as Composer's bearer token for the server packages (step 1) and for the ready-built console files (step 2). It is mounted for those two steps and is not kept in the image.
- For the console files only, the build step can be left off: `REGISTRY_FETCH_ENGINES_ON_START=true` on the API container runs the same command at start, with the token the instance registered with. The server packages are always installed by the build.
- `--strict` fails the build when a listed extension has no ready-built console files on the registry.

### Settings for an extension that loads at runtime

An engine that is built into the console reads its settings (an analytics key, a price id) from the console build's environment. Ready-built console files are built once, for every instance, so they carry none of them. An instance gives them to the engine with one variable in the **API's** environment (`api/.env`, or wherever the API container gets its environment). It is not a console build variable, and the console is not rebuilt:

```bash
REGISTRY_RUNTIME_ENGINES_CONFIG='{"@acme/widgets-engine": {"analytics": {"key": "pk_123"}, "prices": {"annual": "price_1"}}}'
```

The value is a JSON object keyed by engine package. The API merges each engine's part over the config the engine was built with, in the list of runtime engines the console reads at boot, and the engine's `config/environment` then returns the merged result. Objects merge key by key; any other value replaces the built one. The keys are the ones in the extension's own `config/environment.js`; its release notes say which.

That list is public and read before sign-in, so only values a browser may see belong here: publishable keys and ids, never a secret. Restart the API after changing it. An extension with no such settings needs nothing.

## An instance with no extensions

Without `vendor/` here, or without this folder at all, nothing extra is loaded and package discovery reads core's packages only.
