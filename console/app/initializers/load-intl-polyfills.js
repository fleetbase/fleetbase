import translations from 'ember-intl/translations';
import { all } from 'rsvp';

const isBrowser = typeof window !== 'undefined';

/**
 * The zone the browser's own Intl reports, read when this module loads: before
 * the polyfill replaces Intl.DateTimeFormat, whose own default is UTC.
 */
/* istanbul ignore next -- a browser always has Intl */
const BROWSER_TIME_ZONE = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;
const isValidLang = (lang) => typeof lang === 'string' && /^[a-z]{2,3}$/i.test(lang);

// The only caller maps over ember-intl's translation manifest, so a tag is always
// present; the default exists purely as a guard.
/* istanbul ignore next -- unreachable default argument */
function langOf(tag = 'en') {
    return String(tag).toLowerCase().split('-')[0];
}

// The polyfills always replace native Intl: browsers lack data for some of the console's
// languages (Mongolian, for one), and ember-intl refuses to start without it.
async function loadBasePolyfills() {
    await import('@formatjs/intl-numberformat/polyfill-force');
    await import('@formatjs/intl-pluralrules/polyfill-force');
    await import('@formatjs/intl-datetimeformat/polyfill-force');
    await import('@formatjs/intl-relativetimeformat/polyfill-force');
}

/**
 * The first of the browser's preferred languages that has locale data loaded, or English.
 */
export function preferredLanguage(langs, browserLanguages = []) {
    const match = browserLanguages.map((tag) => langOf(tag)).find((lang) => langs.includes(lang));

    return match ?? (langs.includes('en') ? 'en' : langs[0]);
}

/**
 * A formatjs polyfill takes its default locale from whichever locale data registers first.
 * Locale data loads for every translation at once, so without this the default becomes an
 * arbitrary language (Arabic, being first alphabetically) and every Intl call made without
 * an explicit locale formats numbers and dates in it. Pins the polyfills to the user's
 * language instead. A native constructor has no __defaultLocale and is left alone.
 */
export function pinDefaultLocale(lang, intl = Intl) {
    for (const name of ['NumberFormat', 'PluralRules', 'DateTimeFormat', 'RelativeTimeFormat']) {
        const constructor = intl[name];

        if (constructor && typeof constructor.__defaultLocale === 'string') {
            constructor.__defaultLocale = lang;
        }
    }
}

/**
 * The zone the browser's clock runs in, as an IANA name. Intl's own answer,
 * unless it disagrees with the clock (a browser can report UTC while its clock
 * runs elsewhere): then the clock's whole-hour offset as an Etc/GMT zone, whose
 * sign is inverted by convention.
 */
export function clockTimeZone(reported = BROWSER_TIME_ZONE, now = new Date()) {
    const offset = -now.getTimezoneOffset();
    const isUTC = !reported || /^(Etc\/)?(UTC|GMT|UCT|Zulu|Universal)$/i.test(reported);
    if (!isUTC || offset === 0) {
        return reported ?? 'UTC';
    }

    return offset % 60 === 0 ? `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset / 60)}` : reported;
}

/**
 * The DateTimeFormat polyfill formats in UTC unless told otherwise, so every
 * date the console shows without an explicit zone would be in UTC. Pins it to
 * the zone the browser's clock runs in, falling back to UTC for a zone it has
 * no data for. A native constructor has no __setDefaultTimeZone and is left alone.
 */
export function pinDefaultTimeZone(timeZone, intl = Intl) {
    const constructor = intl.DateTimeFormat;
    if (typeof constructor?.__setDefaultTimeZone !== 'function' || !timeZone) {
        return;
    }

    try {
        constructor.__setDefaultTimeZone(timeZone);
    } catch {
        constructor.__setDefaultTimeZone(undefined);
    }
}

async function loadLocaleData(lang) {
    // initialize() already filters the language list through isValidLang, so this is a
    // second line of defence that the initializer itself can never trigger.
    /* istanbul ignore next -- unreachable via initialize() */
    if (!isValidLang(lang)) return;

    return all([
        import(`@formatjs/intl-numberformat/locale-data/${lang}.js`),
        import(`@formatjs/intl-pluralrules/locale-data/${lang}.js`),
        import(`@formatjs/intl-datetimeformat/locale-data/${lang}.js`),
        import(`@formatjs/intl-relativetimeformat/locale-data/${lang}.js`),
    ]);
}

export function initialize(application) {
    // There is no window to polyfill outside a browser. The test suite only ever runs in
    // one, so this arm cannot be exercised.
    /* istanbul ignore next -- no browser, nothing to polyfill */
    if (!isBrowser) return;

    const locales = translations.map(([locale]) => String(locale));
    const langs = [...new Set(locales.map(langOf).filter(isValidLang))];

    application.deferReadiness();

    (async () => {
        await loadBasePolyfills();
        // Every IANA zone, so a date can be shown in whichever zone a user picked: without
        // the data the polyfill knows only UTC and throws for any other zone.
        await all([import('@formatjs/intl-datetimeformat/add-all-tz'), ...langs.map(loadLocaleData)]);
        pinDefaultLocale(preferredLanguage(langs, window.navigator.languages));
        pinDefaultTimeZone(clockTimeZone());
        application.advanceReadiness();
    })();
}

export default {
    name: 'load-intl-polyfills',
    initialize,
};
