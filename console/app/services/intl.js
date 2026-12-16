import IntlService from 'ember-intl/services/intl';
import { debug } from '@ember/debug';
import { ensureIntlLanguages } from '../utils/intl-polyfills';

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
 *
 * Intl locale data loads on demand (utils/intl-polyfills): a locale whose numbers and
 * dates the browser cannot format yet switches once its data has loaded, so nothing
 * renders in it half-formatted. Until then the current locale stays active.
 */
export default class ConsoleIntlService extends IntlService {
    setLocale(locale) {
        const locales = withFallbackLocale(locale);
        const loading = ensureIntlLanguages(locales);
        // A plain property, not a class field: ember-intl's constructor calls setLocale
        // before this class's fields would be initialized.
        const request = (this._pendingLocale = {});

        if (!loading) {
            return super.setLocale(locales);
        }

        return loading
            .catch((error) => {
                // Switch anyway: translations still apply, formatting falls back to the browser's Intl.
                debug(`[intl] Failed to load locale data for ${locales[0]}: ${error.message}`);
            })
            .then(() => {
                // A later switch wins over this one.
                if (this._pendingLocale !== request || this.isDestroying || this.isDestroyed) {
                    return;
                }

                // formatjs's intl objects capture Intl.RelativeTimeFormat when created, which
                // for these locales was before the polyfill or its data: re-create them.
                locales.forEach((entry) => this.addTranslations(entry, {}));
                super.setLocale(locales);
            });
    }

    /**
     * ember-intl creates an Intl instance for every locale it has translations for when it
     * starts, and throws when Intl has no data for one. Data loads per locale on demand
     * (above), so missing data for a locale that is not active is expected, not an error.
     */
    onIntlError(error) {
        if (error?.code === 'MISSING_DATA') {
            return;
        }

        return super.onIntlError(error);
    }
}
