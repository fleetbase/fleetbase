> v0.9.7 ~ "Release-file and setup fixes"

---
## Added

- Files can be kept in Azure Blob Storage: set `FILESYSTEM_DRIVER=azure` with `AZURE_STORAGE_ACCOUNT_NAME`, `AZURE_STORAGE_ACCOUNT_KEY`, `AZURE_STORAGE_CONTAINER` and `AZURE_STORAGE_URL`. File links are signed and expire, as with S3 and Google Cloud Storage. Needs core-api v2.0.9.

## Fixed

- fix: v0.9.5 release-file and setup problems from the docs overhaul (#816) ([#817](https://github.com/fleetbase/fleetbase/pull/817))

_Draft: add the module releases this version ships (core-api v2.0.9, fleetops v0.7.6, ledger v0.1.3, registry-bridge v0.5.1, ember-core v0.4.4, ember-ui v0.4.8) and their notes, update the composer and pnpm locks once those are tagged, and rewrite each line for readers before release._

---
## Upgrading

- To be confirmed before release.

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
---
