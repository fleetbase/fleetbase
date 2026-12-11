import { module, test } from 'qunit';
import { initialize, pinDefaultLocale, preferredLanguage, clockTimeZone, pinDefaultTimeZone } from '@fleetbase/console/initializers/load-intl-polyfills';

module('Unit | Initializer | load-intl-polyfills', function () {
    test('it defers readiness while the polyfills load and advances afterwards', async function (assert) {
        const calls = [];
        let advanced;
        const didAdvance = new Promise((resolve) => (advanced = resolve));

        const application = {
            deferReadiness: () => calls.push('defer'),
            advanceReadiness: () => {
                calls.push('advance');
                advanced();
            },
        };

        initialize(application);

        assert.deepEqual(calls, ['defer'], 'readiness is deferred synchronously');

        // The polyfills load through dynamic imports in a bare async IIFE, which settled()
        // does not track — wait on advanceReadiness itself.
        await didAdvance;

        assert.deepEqual(calls, ['defer', 'advance'], 'readiness advances once the polyfills resolve');
    });
});

module('Unit | Initializer | load-intl-polyfills | default locale', function () {
    test('the preferred language is the first browser language with locale data, else English', function (assert) {
        const langs = ['ar', 'de', 'en', 'fr'];

        assert.strictEqual(preferredLanguage(langs, ['fr-CA', 'en-US']), 'fr');
        assert.strictEqual(preferredLanguage(langs, ['ja-JP', 'en-SG']), 'en');
        assert.strictEqual(preferredLanguage(langs, ['ja-JP']), 'en');
        assert.strictEqual(preferredLanguage(['ar', 'de'], []), 'ar');
    });

    test('a polyfill is pinned to that language instead of the first locale data it loaded', function (assert) {
        // A polyfill records the first locale data it receives as its default ("ar" here); native
        // constructors carry no __defaultLocale and must be left untouched.
        const polyfilled = { __defaultLocale: 'ar' };
        const native = function NativeDateTimeFormat() {};
        const intl = { NumberFormat: polyfilled, PluralRules: { __defaultLocale: 'ar' }, DateTimeFormat: native };

        pinDefaultLocale('en', intl);

        assert.strictEqual(intl.NumberFormat.__defaultLocale, 'en');
        assert.strictEqual(intl.PluralRules.__defaultLocale, 'en');
        assert.strictEqual(native.__defaultLocale, undefined);
    });

    test('after loading, formatting without a locale follows the browser language, not the first locale loaded', async function (assert) {
        let advanced;
        const didAdvance = new Promise((resolve) => (advanced = resolve));

        initialize({ deferReadiness() {}, advanceReadiness: () => advanced() });
        await didAdvance;

        const language = (tag) => String(tag).toLowerCase().split('-')[0];
        const browser = preferredLanguage(['ar', 'bg', 'de', 'en', 'es', 'fa', 'fr', 'it', 'mn', 'pt', 'ru', 'uz', 'vi', 'zh'], navigator.languages);

        assert.strictEqual(language(new Intl.NumberFormat().resolvedOptions().locale), browser);
        assert.strictEqual(language(new Intl.DateTimeFormat().resolvedOptions().locale), browser);
        // Every console language still has data, which ember-intl needs to start.
        assert.strictEqual(Intl.NumberFormat.supportedLocalesOf(['mn']).length, 1);
    });

    test('with no browser languages it falls back to English', function (assert) {
        assert.strictEqual(preferredLanguage(['ar', 'en', 'mn']), 'en');
    });
});

module('Unit | Initializer | load-intl-polyfills | time zone', function () {
    const at = (offsetMinutes) => ({ getTimezoneOffset: () => -offsetMinutes });

    test("the clock's zone: what Intl reports, unless it says UTC while the clock runs elsewhere", function (assert) {
        assert.strictEqual(clockTimeZone('Asia/Ulaanbaatar', at(480)), 'Asia/Ulaanbaatar');
        assert.strictEqual(clockTimeZone('UTC', at(480)), 'Etc/GMT-8', 'east of Greenwich is GMT minus');
        assert.strictEqual(clockTimeZone('Etc/UTC', at(-300)), 'Etc/GMT+5');
        assert.strictEqual(clockTimeZone(null, at(120)), 'Etc/GMT-2');
        assert.strictEqual(clockTimeZone('UTC', at(0)), 'UTC');
        assert.strictEqual(clockTimeZone(null, at(0)), 'UTC');
        assert.strictEqual(clockTimeZone('UTC', at(345)), 'UTC', 'no Etc zone for a part-hour offset');
    });

    test('the polyfill is pinned to it, or to UTC for a zone it has no data for; native Intl is left alone', function (assert) {
        const set = [];
        const intl = {
            DateTimeFormat: {
                __setDefaultTimeZone(zone) {
                    if (zone === 'Mars/Olympus') throw new RangeError('Invalid timeZoneName');
                    set.push(zone);
                },
            },
        };

        pinDefaultTimeZone('Asia/Ulaanbaatar', intl);
        pinDefaultTimeZone('Mars/Olympus', intl);
        pinDefaultTimeZone(undefined, intl);
        pinDefaultTimeZone('Asia/Ulaanbaatar', { DateTimeFormat: function NativeDateTimeFormat() {} });
        assert.deepEqual(set, ['Asia/Ulaanbaatar', undefined]);
    });

    test('after loading, dates format in the clock zone and any zone can be named', async function (assert) {
        let advanced;
        const didAdvance = new Promise((resolve) => (advanced = resolve));
        initialize({ deferReadiness() {}, advanceReadiness: () => advanced() });
        await didAdvance;

        const instant = new Date(Date.UTC(2026, 11, 11, 7, 25));
        const hour = (options) => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', ...options }).format(instant));

        assert.strictEqual(hour({}), instant.getHours(), 'without a zone, the hour on the clock');
        assert.strictEqual(hour({ timeZone: 'Asia/Ulaanbaatar' }), 15);
        assert.strictEqual(hour({ timeZone: 'America/New_York' }), 2);
        assert.strictEqual(hour({ timeZone: 'Etc/GMT-8' }), 15);
    });
});
