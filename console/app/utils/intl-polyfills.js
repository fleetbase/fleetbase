import { debug } from '@ember/debug';
import { all } from 'rsvp';
import { shouldPolyfill as shouldPolyfillNumberFormat } from '@formatjs/intl-numberformat/should-polyfill';
import { shouldPolyfill as shouldPolyfillPluralRules } from '@formatjs/intl-pluralrules/should-polyfill';
import { shouldPolyfill as shouldPolyfillDateTimeFormat } from '@formatjs/intl-datetimeformat/should-polyfill';
import { shouldPolyfill as shouldPolyfillRelativeTimeFormat } from '@formatjs/intl-relativetimeformat/should-polyfill';

/**
 * The zone the browser's own Intl reports, read when this module loads: before
 * the polyfill replaces Intl.DateTimeFormat, whose own default is UTC.
 */
/* istanbul ignore next -- a browser always has Intl */
const BROWSER_TIME_ZONE = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;
const FALLBACK_LANGUAGE = 'en';
const CONSTRUCTORS = ['NumberFormat', 'PluralRules', 'DateTimeFormat', 'RelativeTimeFormat'];
const SHOULD_POLYFILL = [shouldPolyfillNumberFormat, shouldPolyfillPluralRules, shouldPolyfillDateTimeFormat, shouldPolyfillRelativeTimeFormat];

export const isValidLang = (lang) => typeof lang === 'string' && /^[a-z]{2,3}$/i.test(lang);

/**
 * The base language of a locale tag: `'mn-mn'` and `'mn_MN'` become `'mn'`.
 */
export function langOf(tag = FALLBACK_LANGUAGE) {
    return String(tag).toLowerCase().split(/[-_]/)[0];
}

/**
 * The first of the browser's preferred languages that has translations, or English.
 */
export function preferredLanguage(langs, browserLanguages = []) {
    const match = browserLanguages.map((tag) => langOf(tag)).find((lang) => langs.includes(lang));

    return match ?? (langs.includes(FALLBACK_LANGUAGE) ? FALLBACK_LANGUAGE : langs[0]);
}

/**
 * A formatjs polyfill takes its default locale from whichever locale data registers first.
 * Locale data loads for several languages at once, so without this the default becomes an
 * arbitrary one of them and every Intl call made without an explicit locale formats numbers
 * and dates in it. Pins the polyfills to the user's language instead. A native constructor
 * has no __defaultLocale and is left alone.
 */
export function pinDefaultLocale(lang, intl = Intl) {
    for (const name of CONSTRUCTORS) {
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

/**
 * Whether Intl has been replaced by the formatjs polyfills.
 */
export function isPolyfilled(intl = Intl) {
    return CONSTRUCTORS.every((name) => intl[name]?.polyfilled === true);
}

/**
 * Whether Intl can format in a language as it stands. Native Intl: when none of the four
 * formatjs checks asks for a polyfill (they test both missing features and missing
 * locales: Chrome has no Mongolian number or date formats, for one). Polyfilled Intl:
 * when locale data for the language has been added to all four constructors.
 */
export function canFormat(lang, intl = Intl) {
    if (isPolyfilled(intl)) {
        return CONSTRUCTORS.every((name) => intl[name].supportedLocalesOf([lang]).length > 0);
    }

    return SHOULD_POLYFILL.every((shouldPolyfill) => !shouldPolyfill(lang));
}

const localeData = new Map();

function loadLocaleData(lang) {
    if (!localeData.has(lang)) {
        const loading = all([
            import(`@formatjs/intl-numberformat/locale-data/${lang}.js`),
            import(`@formatjs/intl-pluralrules/locale-data/${lang}.js`),
            import(`@formatjs/intl-datetimeformat/locale-data/${lang}.js`),
            import(`@formatjs/intl-relativetimeformat/locale-data/${lang}.js`),
        ]).catch((error) => {
            // Let a later switch retry a chunk that failed to load.
            localeData.delete(lang);
            throw error;
        });

        localeData.set(lang, loading);
    }

    return localeData.get(lang);
}

let installing = null;
let timeZones = null;
let defaultLanguage = FALLBACK_LANGUAGE;

/**
 * Replaces native Intl with the formatjs polyfills, all four at once (they share locale
 * resolution, and RelativeTimeFormat formats through NumberFormat and PluralRules). The
 * cores load in parallel.
 */
function installPolyfills() {
    if (!installing) {
        installing = all([
            import('@formatjs/intl-numberformat/polyfill-force'),
            import('@formatjs/intl-pluralrules/polyfill-force'),
            import('@formatjs/intl-datetimeformat/polyfill-force'),
            import('@formatjs/intl-relativetimeformat/polyfill-force'),
        ]).catch((error) => {
            installing = null;
            throw error;
        });
    }

    return installing;
}

/**
 * Every IANA zone for the DateTimeFormat polyfill, so a date can still be shown in whichever
 * zone a user picked: without the data the polyfill knows only UTC and throws for any other
 * zone. Native Intl has all zones and never needs it.
 */
function loadTimeZones() {
    if (!timeZones) {
        timeZones = import('@formatjs/intl-datetimeformat/add-all-tz').catch((error) => {
            timeZones = null;
            throw error;
        });
    }

    return timeZones;
}

/**
 * Makes sure Intl can format in the given languages, loading only what is missing: nothing
 * when the browser's own Intl covers them, otherwise the polyfills (once) and the locale data
 * of each language not yet loaded. English, the fallback locale, is always kept formattable,
 * and so is the default language Intl calls without a locale are pinned to (`defaultLang`,
 * given once at boot and remembered).
 *
 * Returns null when Intl was already ready, so a caller can stay synchronous then, or a
 * promise that settles once it is.
 */
export function ensureIntlLanguages(languages, { defaultLang } = {}) {
    if (isValidLang(defaultLang)) {
        defaultLanguage = langOf(defaultLang);
    }

    const pinned = defaultLanguage;
    const langs = [...new Set([FALLBACK_LANGUAGE, pinned, ...languages].map((lang) => langOf(lang)).filter(isValidLang))];
    const missing = langs.filter((lang) => !canFormat(lang));
    if (missing.length === 0) {
        return null;
    }

    if (isPolyfilled()) {
        return all(missing.map(loadLocaleData)).then(() => undefined);
    }

    // Native Intl lacks a language (or a feature): once replaced, the polyfills format every
    // language, so they need data for all of them, not just the missing ones. Locale data
    // registers itself only on a polyfilled constructor, so it waits for the cores.
    return installPolyfills()
        .then(() => all([loadTimeZones(), ...langs.map(loadLocaleData)]))
        .then(() => {
            pinDefaultLocale(pinned);
            pinDefaultTimeZone(clockTimeZone());
            debug(`[intl] Polyfilled Intl for ${missing.join(', ')}`);
        });
}
