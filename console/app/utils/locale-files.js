/**
 * The console is built with English only. Every other language, with the strings of every
 * extension, is a script of its own that is loaded when it is chosen (lib/locale-files).
 * index.html says where they are. A language without an address has nothing to load: English,
 * or one that only a runtime engine brought.
 */

/** How long one language may take to download before it counts as failed, in ms. */
export const LOCALE_TIMEOUT = 15000;

const META = 'meta[name="fleetbase:locales"]';
const loading = new Map();

export const normalizeLocale = (locale) => String(locale).trim().toLowerCase().replace(/_/g, '-');

function addresses(doc) {
    try {
        return JSON.parse(doc.querySelector(META)?.content ?? '{}');
    } catch {
        return {};
    }
}

/**
 * The strings of a language that has been loaded, else null.
 *
 * @param {String} locale
 * @return {Object|null}
 */
export function localeMessages(locale) {
    return window.fleetbaseLocales?.[normalizeLocale(locale)] ?? null;
}

/**
 * Loads a language's file. A failed one is asked for again the next time.
 *
 * @param {String} locale
 * @param {Object} [options]
 * @param {Document} [options.doc]
 * @param {Number} [options.timeout]
 * @return {Promise<void>|null} null when there is nothing (left) to load, so a caller can stay
 *   synchronous then
 */
export function loadLocaleFile(locale, { doc = document, timeout = LOCALE_TIMEOUT } = {}) {
    const name = normalizeLocale(locale);
    const address = addresses(doc)[name];
    if (!address || localeMessages(name)) {
        return null;
    }

    if (!loading.has(name)) {
        const script = doc.createElement('script');
        const loaded = new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(`no answer within ${timeout} ms`)), timeout);
            script.onload = () => {
                clearTimeout(timer);
                // A server may answer with a page instead of the file.
                if (localeMessages(name)) {
                    resolve();
                } else {
                    reject(new Error(`${address} is not a language file`));
                }
            };
            script.onerror = () => {
                clearTimeout(timer);
                reject(new Error(`could not load ${address}`));
            };
            script.src = address;
            doc.head.appendChild(script);
        }).finally(() => {
            loading.delete(name);
            script.remove();
        });

        loading.set(name, loaded);
    }

    return loading.get(name);
}
