let page = null;

/** index.html, as this build wrote it. */
const html = async () => (page ??= await (await fetch('/index.html')).text());

/** What index.js of lib/boot-screen writes in from config/environment.js. */
export async function bootConfig() {
    return JSON.parse((await html()).match(/window\.fleetbaseBootConfig = (.*);\n/)[1]);
}

/** The script as the build wrote it into index.html (lib/boot-screen/boot-requests.js), without the settings before it. */
async function script() {
    return (await html()).split(/window\.fleetbaseBootConfig = .*;\n/)[1].split('</script>')[0];
}

/**
 * Runs the script on a page of its own.
 *
 * @param {Object} page `path`, `storage` (key → value, or text as it is), `config`, `answers`
 *     (address → JSON), `builtIn` engines, `version` of the console the storage is from,
 *     `isOffline`
 * @return {Promise<Object>} `asked` (address → options), `preloaded` addresses, `early`
 */
export async function run({ path, storage = {}, config = {}, answers = {}, builtIn = [], version = null, isOffline = false }) {
    const asked = {};
    const preloaded = [];
    const stored = { ...storage, ...(version && { fleetbase_runtime_config_version: version }) };

    const window = {
        location: { pathname: path, protocol: 'https:', hostname: 'console.test' },
        localStorage: { getItem: (key) => (key in stored ? (typeof stored[key] === 'string' ? stored[key] : JSON.stringify(stored[key])) : null) },
        fetch: (url, options) => {
            asked[url] = options;
            return isOffline ? Promise.reject(new TypeError('offline')) : Promise.resolve(new Response(JSON.stringify(answers[url] ?? {})));
        },
        fleetbaseBootConfig: config && { host: 'https://api.test', namespace: 'int/v1', version: '1.0.0', disableRuntimeConfig: true, isProduction: true, ...config },
    };
    const document = {
        head: { appendChild: ({ href }) => preloaded.push(href) },
        createElement: () => ({}),
        querySelector: (selector) => builtIn.some((name) => selector === `meta[name="${name}/config/environment"]`) || null,
    };

    new Function('window', 'document', await script())(window, document);
    // The answers, and what follows from them.
    await new Promise((resolve) => setTimeout(resolve, 20));

    return { asked, preloaded, early: window.fleetbaseEarly };
}
