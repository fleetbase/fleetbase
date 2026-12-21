import translations from 'ember-intl/translations';
import { debug } from '@ember/debug';
import { loadLocaleFile } from '../utils/locale-files';
import { ensureIntlLanguages, preferredLanguage, langOf, isValidLang } from '../utils/intl-polyfills';

export { preferredLanguage, pinDefaultLocale, clockTimeZone, pinDefaultTimeZone } from '../utils/intl-polyfills';

const isBrowser = typeof window !== 'undefined';

/**
 * The locale the console will start in, read the way the application route and the
 * current-user service will read it: the signed-in user's stored `locale` option (or the
 * signed-out one's), from ember-local-storage's `user-options` object. Null when none is
 * stored; the server's answer is applied later through the intl service either way.
 */
export function storedLocale(storage = window.localStorage) {
    try {
        const session = JSON.parse(storage.getItem('ember_simple_auth-session') ?? 'null');
        const owner = session?.authenticated?.token && session?.authenticated?.user ? session.authenticated.user : 'anon';
        const options = JSON.parse(storage.getItem('@fleetbase/storage:user-options') ?? 'null');
        const locale = options?.[`${owner}:locale`];

        return typeof locale === 'string' ? locale : null;
    } catch {
        return null;
    }
}

/**
 * Loads the strings of the language the console starts in, so the first page is drawn in it,
 * and makes Intl ready, before the app boots, for that language and for English. A browser whose own Intl covers both (the usual case) loads nothing; otherwise
 * the formatjs polyfills load with data for just those languages and the browser's
 * preferred one. Any other language loads when the intl service switches to it.
 */
export function initialize(application) {
    // There is no window to polyfill outside a browser. The test suite only ever runs in
    // one, so this arm cannot be exercised.
    /* istanbul ignore next -- no browser, nothing to polyfill */
    if (!isBrowser) return;

    const langs = [...new Set(translations.map(([locale]) => langOf(String(locale))).filter(isValidLang))];
    const defaultLang = preferredLanguage(langs, window.navigator.languages);
    const locale = storedLocale();
    const loading = [ensureIntlLanguages([locale].filter(Boolean), { defaultLang }), locale && loadLocaleFile(locale)].filter(Boolean);
    if (loading.length === 0) return;

    application.deferReadiness();
    // Boot anyway when one fails: formatting falls back to the browser's Intl, and strings to
    // English, which the intl service then says (it asks for the language once more).
    Promise.allSettled(loading).then((results) => {
        results.filter(({ reason }) => reason).forEach(({ reason }) => debug(`[intl] Failed to load the start language: ${reason.message}`));
        application.advanceReadiness();
    });
}

export default {
    name: 'load-intl-polyfills',
    initialize,
};
