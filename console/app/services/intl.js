import IntlService from 'ember-intl/services/intl';
import { debug } from '@ember/debug';
import { getOwner } from '@ember/application';
import { ensureIntlLanguages } from '../utils/intl-polyfills';
import { loadLocaleFile, localeMessages, normalizeLocale } from '../utils/locale-files';

/**
 * The locale every lookup falls back to. Translations are not padded with English at
 * build time (config/ember-intl.js), so a locale holds only its own strings.
 */
export const FALLBACK_LOCALE = 'en-us';

/**
 * The active locales with the fallback as the last entry: `'de-de'` becomes
 * `['de-de', 'en-us']`. ember-intl looks a key up in each locale in turn, and formats
 * numbers and dates with the first.
 */
export function withFallbackLocale(locale) {
    const locales = (Array.isArray(locale) ? locale : [locale]).filter(Boolean);

    return locales.some((entry) => normalizeLocale(entry) === FALLBACK_LOCALE) ? locales : [...locales, FALLBACK_LOCALE];
}

/** A language in its own name, `Deutsch` for `de-de`, else its tag. */
function languageName(locale) {
    try {
        const [language, region] = normalizeLocale(locale).split('-');
        return new Intl.DisplayNames([language], { type: 'language' }).of(region ? `${language}-${region.toUpperCase()}` : language);
    } catch {
        return locale;
    }
}

/**
 * ember-intl's service with English kept as the last active locale, so a key the user's
 * locale lacks renders in English instead of "Missing translation". Every caller that
 * sets a locale (the application route, ember-core's current-user and language services,
 * ember-ui's locale tray, engines) goes through here. `primaryLocale` stays the locale
 * that was asked for.
 *
 * The strings of every language but English, and Intl's data for a language whose numbers and
 * dates the browser cannot format, load on demand (utils/locale-files, utils/intl-polyfills).
 * A locale switches once both are there, so nothing renders in it half-translated; until then
 * the current one stays active. `setLocale` is synchronous when nothing has to load, else it
 * returns a promise that never rejects.
 */
export default class ConsoleIntlService extends IntlService {
    /**
     * @param {String|Array<String>} locale
     * @return {undefined|Promise<Boolean>} false when the language could not be downloaded: the
     *   current one stays, and a notification offers to try again
     */
    setLocale(locale) {
        const locales = withFallbackLocale(locale);
        const files = locales.map((entry) => loadLocaleFile(entry)).filter(Boolean);
        const formats = ensureIntlLanguages(locales);
        // A plain property, not a class field: ember-intl's constructor calls setLocale
        // before this class's fields would be initialized.
        const request = (this._pendingLocale = {});
        // A later switch wins over this one.
        const isCurrent = () => this._pendingLocale === request && !this.isDestroying && !this.isDestroyed;

        if (files.length === 0 && !formats) {
            this.addLoadedMessages(locales);
            this.removeLocaleNotice();
            return super.setLocale(locales);
        }

        const formatsReady = formats?.catch((error) => {
            // Switch anyway: translations still apply, formatting falls back to the browser's Intl.
            debug(`[intl] Failed to load locale data for ${locales[0]}: ${error.message}`);
        });

        return Promise.all([formatsReady, ...files]).then(
            () => {
                if (isCurrent()) {
                    // formatjs's intl objects capture Intl.RelativeTimeFormat when created, which
                    // for these locales was before the polyfill or its data: re-create them.
                    locales.forEach((entry) => this.addTranslations(entry, {}));
                    this.addLoadedMessages(locales);
                    this.removeLocaleNotice();
                    super.setLocale(locales);
                }
                return true;
            },
            (error) => {
                debug(`[intl] Failed to load ${locales[0]}: ${error.message}`);
                if (isCurrent()) {
                    this.offerToRetry(locales);
                }
                return false;
            }
        );
    }

    /**
     * Adds the strings of languages whose file has loaded. What is there already wins: runtime
     * engines add theirs at the start, over the console's, before or after a file arrives.
     */
    addLoadedMessages(locales) {
        this._mergedLocales ??= new Set();

        for (const locale of locales.map(normalizeLocale)) {
            const messages = localeMessages(locale);
            if (messages && !this._mergedLocales.has(locale)) {
                this._mergedLocales.add(locale);
                this.addTranslations(locale, { ...messages, ...this.translationsFor(locale) });
            }
        }
    }

    /**
     * Says that a language could not be downloaded. Clicking tries again, and once that has
     * failed too, reloads the page: after an update of Fleetbase the file has another name.
     */
    offerToRetry(locales) {
        const notifications = getOwner(this)?.lookup('service:notifications');
        const shouldReload = this._retriedLocale === locales[0];

        this.removeLocaleNotice();
        this._localeNotice = notifications?.warning(this.t(shouldReload ? 'app.language-unavailable-reload' : 'app.language-unavailable', { language: languageName(locales[0]) }), {
            autoClear: false,
            onClick: () => {
                if (shouldReload) {
                    return this.reloadPage();
                }

                this._retriedLocale = locales[0];
                this.removeLocaleNotice();
                this.setLocale(locales);
            },
        });
    }

    removeLocaleNotice() {
        if (this._localeNotice) {
            getOwner(this)?.lookup('service:notifications')?.removeNotification(this._localeNotice);
            this._localeNotice = null;
        }
    }

    /* istanbul ignore next -- a test run cannot reload its page and survive */
    reloadPage() {
        window.location.reload();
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
