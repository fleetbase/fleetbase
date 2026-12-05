> v0.9.4 ~ "Extension pages keep their details, and Docker installs can install"

---
## Highlights

- **On Docker, extensions that build on another extension can be installed again.** With the stock `docker-compose.yml`, every extension that needs another one (Fleet-Ops 0.6 or later, for example) read "Not available here. This extension can't be installed on this Fleetbase.", installed ones included, and a free one showed a disabled "Not available" button instead of Get. The API looked for the console's extensions in `host-modules.json`, which lists the console's shared modules and no extensions, so it took every required extension for missing. It now reads `extensions.json`, the list every console build already serves next to `host-modules.json`, and checks the required versions against it. (registry-bridge 0.4.4)
- **An extension the API cannot look up is unknown, not missing.** When the API can read neither the console's `extensions.json` nor its `package.json`, it no longer holds a required extension against the instance. An extension that only needs a newer Fleetbase then says so, instead of "Not available here". (registry-bridge 0.4.4)
- **An extension's page keeps its screenshots, links, languages and version list.** On an extension's page in Extensions the screenshots, the Languages fact, the "Help and links" card and the list under What's new could disappear a moment after the page loaded. The list of other extensions in the same category, at the bottom of the page, carries none of them, and the API was sending them empty, which overwrote what the page had already loaded. v0.9.2 fixed this for the description; a list entry now sends none of the values only the page itself carries. (registry-bridge 0.4.4)
- **Extensions no longer carry a copy of the console's translations.** Each of the ten extensions built into the console had the console's merged translations for every language in its own `engine-vendor.js`: 7.7 MB each, which the console never read but downloaded the first time an extension was opened. They are gone. The ten files go from 79,099 KB to 182 KB together, and a built console from 137,557 KB to 53,668 KB. (ember-core 0.4.3)
- **The console's main script is over a third smaller.** `vendor.js` goes from 12,932 KB to 7,962 KB (3,508 KB to 1,910 KB gzipped). The build used to copy the English text into every other language for each string that language has not translated, and that padding was 63% of the console's translations. A string without a translation still shows in English; it is now looked up when the console runs.
- **The console's Docker image serves its files compressed.** nginx in the image sent everything uncompressed. It now gzips scripts, styles, JSON and SVG, so `vendor.js` is 1,923 KB on the wire instead of 12,932 KB.

---
## Component Versions
- `registry-bridge`: `0.4.4`
- `ember-core`: `0.4.3`
- Works with the Registry Service `v2.0.1` and `@fleetbase/cli` `2.0.x`

---
## Upgrading

No migrations and no configuration changes. Update the API and the console together: the version list under What's new needs the new console, everything else is fixed by the API alone.

- Docker: nothing to set. The API reads `extensions.json` from where `REGISTRY_HOST_MODULES_PATH` points, which is `http://console:4200/extensions.json` with the stock `docker-compose.yml`.
- If you set `REGISTRY_HOST_MODULES_PATH` to a file path, the API looks for `extensions.json` in the same folder. Without one there, and without a console checkout beside the API, required extensions are not checked.
- An extension installed from the registry keeps its own copy of the translations until its publisher builds and publishes it again with ember-core 0.4.3. It works as before either way.
- An extension installed from the registry that ships English only now shows its English text to someone using another language. Before, they saw "Missing translation".

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
---
