import IntlService from 'ember-intl/services/intl';

/**
 * The locale every lookup falls back to. Translations are not padded with English at
 * build time (config/ember-intl.js), so a locale holds only its own strings.
 */
export const FALLBACK_LOCALE = 'en-us';

const normalize = (locale) => String(locale).trim().toLowerCase().replace(/_/g, '-');

/**
 * The active locales with the fallback as the last entry: `'de-de'` becomes
 * `['de-de', 'en-us']`. ember-intl looks a key up in each locale in turn, and formats
 * numbers and dates with the first.
 */
export function withFallbackLocale(locale) {
    const locales = (Array.isArray(locale) ? locale : [locale]).filter(Boolean);

    return locales.some((entry) => normalize(entry) === FALLBACK_LOCALE) ? locales : [...locales, FALLBACK_LOCALE];
}

/**
 * ember-intl's service with English kept as the last active locale, so a key the user's
 * locale lacks renders in English instead of "Missing translation". Every caller that
 * sets a locale (the application route, ember-core's current-user and language services,
 * ember-ui's locale tray, engines) goes through here. `primaryLocale` stays the locale
 * that was asked for.
 */
export default class ConsoleIntlService extends IntlService {
    setLocale(locale) {
        return super.setLocale(withFallbackLocale(locale));
    }
}
