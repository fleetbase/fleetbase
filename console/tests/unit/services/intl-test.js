import { module, test } from 'qunit';
import Service from '@ember/service';
import { waitUntil } from '@ember/test-helpers';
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

    test('the build lists every language and carries the strings of English only', async function (assert) {
        const files = JSON.parse(document.querySelector('meta[name="fleetbase:locales"]').content);
        const names = Object.keys(files);

        assert.ok(names.includes('fr-fr'));
        assert.notOk('en-us' in files);
        names.forEach((locale) => assert.true(this.intl.locales.includes(locale), `${locale} can be chosen`));
        assert.strictEqual(this.intl.translationsFor('fr-fr')['common.cancel'], undefined, 'not in the first download');

        // What a runtime engine added at the start stays, over the console's.
        this.intl.addTranslations('fr-fr', { common: { cancel: 'Laisser tomber' } });
        assert.true(await this.intl.setLocale('fr-fr'));

        const french = this.intl.translationsFor('fr-fr');
        assert.strictEqual(french['common.cancel'], 'Laisser tomber');
        assert.ok(french['common.save'], 'the file filled in the rest');
        assert.ok(
            Object.keys(this.intl.translationsFor('en-us')).some((key) => !(key in french)),
            'and is not padded with English'
        );
    });

    test('a language that cannot be downloaded leaves the current one and offers to try again, then to reload', async function (assert) {
        const meta = document.querySelector('meta[name="fleetbase:locales"]');
        const content = meta.content;
        const notices = [];
        const removed = [];
        this.owner.register(
            'service:notifications',
            class extends Service {
                warning(message, options) {
                    notices.push({ message, ...options });
                    return notices.at(-1);
                }
                removeNotification(notice) {
                    removed.push(notice);
                }
            }
        );
        let reloads = 0;
        this.intl.reloadPage = () => (reloads += 1);

        try {
            meta.content = JSON.stringify({ 'ja-jp': 'blob:gone' });
            await this.intl.setLocale('en-us');

            assert.false(await this.intl.setLocale('ja-jp'));
            assert.strictEqual(this.intl.primaryLocale, 'en-us');
            assert.strictEqual(notices.length, 1);
            assert.false(notices[0].autoClear);
            assert.ok(/click here to try again/.test(notices[0].message), notices[0].message);

            notices[0].onClick();
            assert.deepEqual(removed, [notices[0]]);
            await waitUntil(() => notices.length === 2);
            assert.ok(/reload/.test(notices[1].message), notices[1].message);
            notices[1].onClick();
            assert.strictEqual(reloads, 1);
        } finally {
            meta.content = content;
        }
    });

    test('the notice names the language in its own words, or by its tag', async function (assert) {
        const notices = [];
        this.owner.register(
            'service:notifications',
            class extends Service {
                warning(message) {
                    notices.push(message);
                    return message;
                }
                removeNotification() {}
            }
        );

        this.intl.offerToRetry(['de']);
        this.intl.offerToRetry(['!!']);

        assert.ok(notices[0].includes('Deutsch'), notices[0]);
        assert.ok(notices[1].includes('!!'), notices[1]);
    });

    test('a download that fails after a later switch says nothing', async function (assert) {
        const meta = document.querySelector('meta[name="fleetbase:locales"]');
        const content = meta.content;
        const notices = [];
        this.owner.register(
            'service:notifications',
            class extends Service {
                warning(message) {
                    notices.push(message);
                }
                removeNotification() {}
            }
        );

        try {
            meta.content = JSON.stringify({ 'ja-jp': 'blob:gone' });
            const failing = this.intl.setLocale('ja-jp');
            await this.intl.setLocale('en-us');

            assert.false(await failing);
            assert.deepEqual(notices, [], 'the switch it belonged to was replaced');
            assert.deepEqual(this.intl.locale, ['en-us']);
        } finally {
            meta.content = content;
        }
    });

    test('a language whose number and date data cannot be loaded switches anyway', async function (assert) {
        // formatjs has no data for "zz", so loading it fails: strings still switch, and formatting
        // falls back to what Intl has. Mongolian first, so Intl is the polyfill and only the data is missing.
        await this.intl.setLocale('mn-mn');
        assert.true(await this.intl.setLocale('zz-zz'));
        assert.deepEqual(this.intl.locale, ['zz-zz', 'en-us']);
        assert.strictEqual(this.intl.t('fallback-test.both'), 'English', 'English fills in the strings');

        await this.intl.setLocale('en-us');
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
