# Fleetbase Cloud stacks

What a Fleetbase Cloud stack adds to `main` when it is deployed. One folder per stack, named after its
deploy branch: `qa` for `deploy/qa`, `production` for `deploy/production`.

A stack is deployed from a commit of `main`. Nothing here is used by a self-hosted install, by the
published Docker images or by any build other than `cd.yml`.

| File | What `cd.yml` does with it |
|---|---|
| `<stack>/extensions/composer.json` and `composer.lock` | Copied over `api/extensions/` before the API image is built, so the image installs the stack's extensions. |
| `<stack>/console.env` | Copied over `console/environments/.env.production` before the console is built. |

Both are optional. A stack without them builds what `main` holds.

## Extensions

`extensions/` is the stack's own copy of the `api/extensions` Composer project
([api/extensions/README.md](../../api/extensions/README.md), "An image that ships its extensions"): the
extensions the stack's image carries, at locked versions, from the registry the stack uses. `qa` points
its `fleetbase-registry-service` repository at `registry.qa.fleetbase.io`; `production` keeps the default,
`registry.fleetbase.io`. The image build installs the server packages and fetches each extension's
ready-built console files with the environment's `REGISTRY_TOKEN` secret.

Apart from the extensions it requires and the registry it names, a stack's manifest is kept the same as
`api/extensions/composer.json`; the check below fails when it drifts.

### After a core package changes

The lock records `fleetbase/core-platform`, the description of the packages core installs, so it has to
follow core's `composer.lock`. On a release branch that changes a core package:

```bash
cd api && composer install && cd ..
.github/scripts/stack-extensions.sh refresh
```

Commit the changed locks. It needs no registry token: the extensions keep their locked versions. API CI
runs `.github/scripts/stack-extensions.sh check` and fails a branch whose stack locks are behind.

### Adding or upgrading an extension

In a scratch copy of the stack's project, with core installed in `api/`:

```bash
work="$(mktemp -d)"
cp .github/stacks/qa/extensions/composer.* "$work/"
php api/scripts/extensions-core-platform.php api "$work"
composer require fleetbase/pallet-api:^0.1 --no-install --no-scripts --working-dir="$work"
cp "$work"/composer.json "$work"/composer.lock .github/stacks/qa/extensions/
```

A private or paid extension needs a registry token for this, as Composer's bearer token for the
registry's host: `COMPOSER_AUTH='{"bearer": {"registry.qa.fleetbase.io": "flbp_…"}}'` (a personal token
with the `install` scope, or the instance token). The extension's release must have ready-built console
files: the image build fails when one has none.

Do `qa` first, deploy it, then make the same change for `production` against its own registry. The two
stacks are separate: nothing is copied from one to the other.

## Console environment

`console.env` holds the console build's values for the stack that are not secret and do not come from
the stack's SSM build parameter (`/actions/<project>/<stack>/configuration`). Values from that parameter
are in the build's environment and win over the file. `cd.yml` then appends `EXTENSIONS` and
`STRIPE_KEY` from the environment's secrets.

## Socket server

`cd.yml` deploys the API, scheduler and events services and the console. It does not deploy the socket
service (`socketcluster` in each stack's cluster): that service runs the published
`fleetbase/fleetbase-socket` image at a released tag, and Pulumi owns it, in
[fleetbase/infra](https://github.com/fleetbase/infra) (`infra/fleetbase`, config `socket_image_tag`).

Why Pulumi and not this workflow:

- The task definition holds more than an image: the shared socket key (from SSM), the internal listener
  on 8001, its security groups and its private DNS name. A revision registered here would drift from
  Pulumi's and be put back by the next `pulumi up`.
- `ecs-tool deploy` swaps the tag of images built by `docker-bake.hcl` and pushed to the stack's ECR.
  The socket image is not built here; it is published to Docker Hub with each release.
- The socket server changes far less often than the API and console, and socket auth's switch, mode
  and origins are runtime settings (Admin → Configure → Socket) that it polls from the API, so a
  release does not need to restart it.

To move a stack to another socket server release, change `socket_image_tag` in
`infra/fleetbase/Pulumi.<stack>.yaml`, preview and apply it for `qa`, check it, then do the same for
`production`. When a release changes what the API and the socket server exchange (`/publish`, `/stats`,
`int/v1/socket/authorize` or `int/v1/socket/config`), bump the tag in the same rollout as the release.

## Deploying

- **A release.** Merging a `release/v*` branch into `main` tags the release (`release.yml`), then deploys
  the merge commit: `qa` first and, when that deploy has succeeded, `production` after a reviewer's
  approval.
- **Anything else on `main`** (a new extension version here, a fix): run the **Deploy to Fleetbase Cloud**
  workflow (`deploy.yml`) from `main`, to `qa` or to `qa-and-production`.
- **By hand**, as before: push a commit to `deploy/<stack>`.

The workflow only ever fast-forwards a deploy branch. If `deploy/<stack>` holds a commit that `main` does
not contain, it stops; bring that commit into `main`, or reset the branch deliberately:

```bash
git push --force-with-lease origin origin/main:deploy/qa
```

That push is itself a deploy of `main` to the stack.

### The approval for production

The production job runs in the `production-approval` environment and waits there for a required
reviewer. It refuses to deploy when that environment has no required reviewers. Leave the environment
without a deployment branch rule: the job runs from `main` or from a release's merge.

The `qa` and `production` environments are `cd.yml`'s (secrets, variables) and have no reviewers:
every job of every deploy would wait on them.
