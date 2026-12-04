> v0.9.2 ~ "Settings for extensions that load at runtime"

---
## Highlights

- **An instance gives its runtime extensions their settings.** An extension built into the console reads values such as an analytics key or a price id from the console build's environment. Ready-built console files are built once for the registry and carry none of them, which kept such an extension from loading at runtime. The new `REGISTRY_RUNTIME_ENGINES_CONFIG`, in the API's environment, is a JSON object keyed by engine package; the API merges each engine's part over the config the engine was built with, and the console hands the result to the engine. No console rebuild. See `api/extensions/README.md`. (registry-bridge 0.4.2, ember-core 0.4.2)
- **A runtime extension's config really is the one the API sends.** The config module inside an engine's ready-built files used to win over the config in the list of runtime engines, so nothing an instance set reached the engine. The console now defines the engine's config from that list before the engine loads. (ember-core 0.4.2)
- **A listing keeps its description.** On an extension's page in Extensions the description showed for a moment and was then replaced by the subtitle. The "More like this" list carries only the subtitle, and the API was filling the missing description with it, which overwrote the full one the page had already loaded. A list entry now sends no description. (registry-bridge 0.4.3)

---
## Component Versions
- `registry-bridge`: `0.4.3`
- `ember-core`: `0.4.2`
- Works with the Registry Service `v2.0.1` and `@fleetbase/cli` `2.0.x`

---
## Upgrading

Nothing to do for an instance whose extensions have no build-time settings.

For an extension that used to take settings from the console build and now loads at runtime:

1. Set `REGISTRY_RUNTIME_ENGINES_CONFIG` in the API's environment, with that extension's keys under its engine package name. Only values a browser may see: the list it goes into is public.
2. Restart the API.
3. Take the engine out of the console's `package.json`, and the settings out of the console build, once it loads at runtime.

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
---
