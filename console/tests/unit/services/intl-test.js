import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import { FALLBACK_LOCALE, withFallbackLocale } from '@fleetbase/console/services/intl';
import { canFormat } from '@fleetbase/console/utils/intl-polyfills';

module('Unit | Service | intl', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        this.intl = this.owner.lookup('service:intl');
        this.intl.addTranslations('en-us', { 'fallback-test': { both: 'English', 'english-only': 'Only English, {name}' } });
        this.intl.addTranslations('de-de', { 'fallback-test': { both: 'Deutsch' } });
    });

    test('English is kept as the last active locale', function (assert) {
        assert.strictEqual(FALLBACK_LOCALE, 'en-us');
        assert.deepEqual(withFallbackLocale('de-de'), ['de-de', 'en-us']);
        assert.deepEqual(withFallbackLocale(['fr-fr', 'de-de']), ['fr-fr', 'de-de', 'en-us']);
        assert.deepEqual(withFallbackLocale(['en-US']), ['en-US'], 'not added twice, whatever the casing');
        assert.deepEqual(withFallbackLocale(['en_us']), ['en_us']);
        assert.deepEqual(withFallbackLocale(['de-de', 'en-us']), ['de-de', 'en-us']);
        assert.deepEqual(withFallbackLocale(undefined), ['en-us']);
    });

    test('setLocale adds the fallback and keeps the primary locale', async function (assert) {
        // Resolves at once when Intl formats the locale already, else once its data has loaded.
        await this.intl.setLocale(['de-de']);

        assert.deepEqual(this.intl.locale, ['de-de', 'en-us']);
        assert.strictEqual(this.intl.primaryLocale, 'de-de');

        await this.intl.setLocale('en-US');

        assert.deepEqual(this.intl.locale, ['en-us']);
        assert.strictEqual(this.intl.primaryLocale, 'en-us');
    });

    test('a key the active locale lacks renders in English', async function (assert) {
        await this.intl.setLocale(['de-de']);

        assert.strictEqual(this.intl.t('fallback-test.both'), 'Deutsch', 'the locale wins where it has the key');
        assert.strictEqual(this.intl.t('fallback-test.english-only', { name: 'Ada' }), 'Only English, Ada');
        assert.true(this.intl.exists('fallback-test.english-only'));
        assert.false(this.intl.exists('fallback-test.nowhere'));
        assert.strictEqual(this.intl.formatNumber(1234.5), '1.234,5', 'numbers are formatted for the primary locale');
    });

    test('the bundled translations are not padded with English', function (assert) {
        const english = Object.keys(this.intl.translationsFor('en-us'));
        const others = this.intl.locales.filter((locale) => locale !== 'en-us');
        const sparse = others.filter((locale) => {
            const messages = this.intl.translationsFor(locale);
            return english.some((key) => !(key in messages));
        });

        assert.ok(others.length > 0, 'other locales are bundled');
        assert.ok(sparse.length > 0, 'a build that pads with English gives every locale every English key');
    });

    test('a locale Intl cannot format yet switches once its data has loaded', async function (assert) {
        await this.intl.setLocale('en-us');
        const switching = this.intl.setLocale('mn-mn');

        if (!canFormat('mn')) {
            assert.deepEqual(this.intl.locale, ['en-us'], 'the current locale stays active while the data loads');
        }
        await switching;

        assert.deepEqual(this.intl.locale, ['mn-mn', 'en-us']);
        assert.true(canFormat('mn'), 'Mongolian numbers and dates format now');
        assert.strictEqual(this.intl.formatNumber(1234.5), new Intl.NumberFormat('mn').format(1234.5));
    });

    test('a later switch wins over one still loading', async function (assert) {
        await this.intl.setLocale('mn-mn');
        const slow = this.intl.setLocale('uz-uz');
        await this.intl.setLocale('en-us');
        await slow;

        assert.deepEqual(this.intl.locale, ['en-us'], 'the Uzbek switch, finishing last, does not undo the English one');
    });

    test('missing locale data for a locale that is not active is not an error', function (assert) {
        assert.strictEqual(this.intl.onIntlError({ code: 'MISSING_DATA' }), undefined);
        assert.throws(() => this.intl.onIntlError(new Error('real failure')), 'other errors still surface');
    });
});
