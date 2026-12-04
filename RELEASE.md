> v0.9.3 ~ "An image installs its private and paid extensions from the registry"

---
## Highlights

- **The image build can install private and paid extensions from the registry.** An image that ships its extensions lists them in `api/extensions`, and the build installs them. Until now that install had only a GitHub token, so a private or paid extension could not come from the Registry Service's Composer repository. The build now takes a registry token (an instance token, or a personal token with the `install` scope) as the build secret `registry_token` and sends it, as Composer's bearer token, to the registry only. The same token fetches the ready-built console files. It is mounted for those two steps and is not kept in a layer. See "An image that ships its extensions" in `api/extensions/README.md`.
- **The extensions manifest lists the registry from the start.** `api/extensions/composer.json` now ships with the `fleetbase-registry-service` Composer repository at `https://registry.fleetbase.io/composer`, so a package published on the registry can be required with no repository to add first. Before, the entry appeared on the first install from the Extensions page. An instance set to another registry (`REGISTRY_SERVICE_URL`) still gets its own URL in that entry from the installer and from `extensions:migrate-manifest`.
- **`docker buildx bake` passes the token.** Set `REGISTRY_TOKEN` in the environment and the `app` targets get the secret. Without it nothing changes.
- **The deploy workflow builds such an image.** `cd.yml` passes the environment's `REGISTRY_TOKEN` secret and `REGISTRY_SERVICE_URL` variable to the build, and fetches the extensions' ready-built console files at build time.

---
## Component Versions
- No package versions change. This release changes the image build only.
- Works with the Registry Service `v2.0.1` and `@fleetbase/cli` `2.0.x`

---
## Upgrading

Nothing to do for an instance with no extensions in its image, or with free public ones only.

For an image that ships private or paid extensions:

1. Require them in `api/extensions/composer.json` (the `fleetbase-registry-service` Composer repository is already listed) and commit the lock file.
2. Give the build a registry token (an instance token, or a personal token with the `install` scope): `REGISTRY_TOKEN` with `docker buildx bake`, or `--secret id=registry_token,env=REGISTRY_TOKEN` with `docker build`.
3. For a registry other than `registry.fleetbase.io`, set `REGISTRY_SERVICE_URL` to the same registry the Composer repository points at.

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
---
