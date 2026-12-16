> v0.9.9 ~ "Security release: core-api 2.0.10 and FleetOps 0.7.8"

---
## Security

This release fixes ten published security advisories. Every install should upgrade.

**core-api 2.0.10** ([release notes](https://github.com/fleetbase/core-api/releases/tag/v2.0.10))

- **Report computed columns can no longer run SQL, and password reset codes are stored hashed** ([GHSA-4wcv-x6v4-82mx](https://github.com/fleetbase/core-api/security/advisories/GHSA-4wcv-x6v4-82mx), critical).
- **Verification codes have an attempt limit and accept only text** ([GHSA-4h72-539q-rpmv](https://github.com/fleetbase/core-api/security/advisories/GHSA-4h72-539q-rpmv), critical). A code locks after 5 wrong tries (3 for password reset), and `auth/create-verification-session` no longer shows which addresses have accounts.
- **Only permissions and policies you hold can be granted** ([GHSA-55hm-r9g9-p6g4](https://github.com/fleetbase/core-api/security/advisories/GHSA-55hm-r9g9-p6g4), high).
- **A personal sign-in token reaches the organization's public API only for drivers and administrators** ([GHSA-j54q-gfqp-r62g](https://github.com/fleetbase/core-api/security/advisories/GHSA-j54q-gfqp-r62g), high).
- **Photo URLs are fetched only from public addresses** ([GHSA-p9p7-573f-r9h8](https://github.com/fleetbase/core-api/security/advisories/GHSA-p9p7-573f-r9h8), high). Only public http(s) addresses on ports 80 and 443, each redirect checked again (at most 3), a 10 MB cap, and only real images are stored.
- **Roles and invites give only what the inviter holds** ([GHSA-2rqv-8q6c-j7fx](https://github.com/fleetbase/core-api/security/advisories/GHSA-2rqv-8q6c-j7fx), medium).
- **API keys and other credentials stay out of request and webhook logs** ([GHSA-26ph-57xf-2rm2](https://github.com/fleetbase/core-api/security/advisories/GHSA-26ph-57xf-2rm2), medium). Logs stored before this release are redacted when read.
- **Sandbox events no longer reach live webhooks** ([GHSA-fj29-h88j-q63f](https://github.com/fleetbase/core-api/security/advisories/GHSA-fj29-h88j-q63f), medium).
- **A file's storage location is set only by the server** ([GHSA-h773-vhxh-5hhr](https://github.com/fleetbase/core-api/security/advisories/GHSA-h773-vhxh-5hhr), medium).

**FleetOps 0.7.8** ([fleetbase/fleetops#454](https://github.com/fleetbase/fleetops/pull/454))

- **Contact, driver and entity photo URLs no longer make the server fetch internal addresses** ([GHSA-mm7x-23j9-j243](https://github.com/fleetbase/fleetops/security/advisories/GHSA-mm7x-23j9-j243), high). Fixed by core-api 2.0.10, which FleetOps now requires.
- **An order can't be given another organization's driver or vehicle.** Creating or updating an order in the console refuses a driver or vehicle from another organization, with a message to choose one of your own.

---
## Module versions

| Package | Version |
| --- | --- |
| core-api | 2.0.10 |
| FleetOps (API and engine) | 0.7.8 |

---
## Upgrading

- No migrations and no new settings.
- **Personal tokens on `/v1`:** an integration that calls `/v1` with a console member's or customer's own sign-in token, instead of an API key, now gets 403 unless that person is a driver or an administrator. Use an API key (console → Developers → API Keys).
- **Roles:** a member who isn't an administrator can give only roles whose permissions they all hold. The error names the permission they're missing.
- **Sandbox webhooks:** test-mode webhook endpoints must exist in the sandbox database, which is where the console creates them in sandbox mode.
- **Photo URLs:** URLs that aren't images (SVG, PDF and others), ports other than 80 and 443, and more than 3 redirects are refused. `fleetbase.file_resolver` in core-api's config can allow extra hosts or ports, or turn URL downloads off.
- **Extensions:** code that builds file records from client input should set `disk`, `path` and `bucket` itself, as FleetOps and Storefront do.

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
