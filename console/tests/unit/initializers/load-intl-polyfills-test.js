import { module, test } from 'qunit';
import { initialize, storedLocale, pinDefaultLocale, preferredLanguage, clockTimeZone, pinDefaultTimeZone } from '@fleetbase/console/initializers/load-intl-polyfills';
import { ensureIntlLanguages, canFormat, isPolyfilled, isValidLang, langOf, loadOnce } from '@fleetbase/console/utils/intl-polyfills';

const USER_OPTIONS = '@fleetbase/storage:user-options';
const SESSION = 'ember_simple_auth-session';

/** A localStorage stand-in holding the given items. */
const storageWith = (items) => ({ getItem: (key) => (key in items ? items[key] : null) });

/** Polyfill Intl, as a switch to a language the browser cannot format does (Chrome has no Mongolian). */
async function polyfillIntl() {
    await ensureIntlLanguages(['mn']);
    return isPolyfilled();
}

module('Unit | Initializer | load-intl-polyfills', function (hooks) {
    hooks.beforeEach(function () {
        this.storedOptions = window.localStorage.getItem(USER_OPTIONS);
        this.storedSession = window.localStorage.getItem(SESSION);
        window.localStorage.removeItem(SESSION);
        this.application = (calls) => {
            let advanced;
            const didAdvance = new Promise((resolve) => (advanced = resolve));
            return {
                didAdvance,
                deferReadiness: () => calls.push('defer'),
                advanceReadiness: () => {
                    calls.push('advance');
                    advanced();
                },
            };
        };
    });

    hooks.afterEach(function () {
        const restore = (key, value) => (value === null ? window.localStorage.removeItem(key) : window.localStorage.setItem(key, value));
        restore(USER_OPTIONS, this.storedOptions);
        restore(SESSION, this.storedSession);
    });

    test('a browser whose Intl formats the start languages boots without loading anything', function (assert) {
        window.localStorage.setItem(USER_OPTIONS, JSON.stringify({ 'anon:locale': 'en-us' }));
        const calls = [];

        initialize(this.application(calls));

        assert.true(canFormat('en'), 'English always formats');
        assert.deepEqual(calls, [], 'readiness is never deferred');
    });

    test('a stored locale the browser cannot format defers readiness until its data has loaded', async function (assert) {
        window.localStorage.setItem(USER_OPTIONS, JSON.stringify({ 'anon:locale': 'mn-mn' }));
        const calls = [];
        const ready = canFormat('mn');
        const application = this.application(calls);

        initialize(application);

        if (ready) {
            // An earlier test already loaded Mongolian: nothing is left to wait for.
            assert.deepEqual(calls, [], 'already formattable: no wait');
            return;
        }
        assert.deepEqual(calls, ['defer'], 'readiness is deferred synchronously');
        await application.didAdvance;
        assert.deepEqual(calls, ['defer', 'advance'], 'and advances once the data has loaded');
        assert.true(canFormat('mn'));
    });

    test('a start language that cannot be downloaded still lets the console boot', async function (assert) {
        const meta = document.querySelector('meta[name="fleetbase:locales"]');
        const content = meta.content;
        meta.content = JSON.stringify({ 'ja-jp': 'blob:gone' });
        window.localStorage.setItem(USER_OPTIONS, JSON.stringify({ 'anon:locale': 'ja-jp' }));
        const calls = [];
        const application = this.application(calls);

        try {
            initialize(application);
            assert.deepEqual(calls, ['defer']);
            await application.didAdvance;
            assert.deepEqual(calls, ['defer', 'advance'], 'the failure is logged and the boot goes on');
        } finally {
            meta.content = content;
        }
    });

    test("the stored locale is the signed-in user's, else the signed-out one", function (assert) {
        const options = { 'anon:locale': 'de-de', 'user_1:locale': 'mn-mn', 'user_2:locale': 42 };
        const signedIn = (user) => JSON.stringify({ authenticated: { token: 't', user } });

        assert.strictEqual(storedLocale(storageWith({ [USER_OPTIONS]: JSON.stringify(options) })), 'de-de', 'signed out');
        assert.strictEqual(storedLocale(storageWith({ [USER_OPTIONS]: JSON.stringify(options), [SESSION]: signedIn('user_1') })), 'mn-mn', 'signed in');
        assert.strictEqual(storedLocale(storageWith({ [USER_OPTIONS]: JSON.stringify(options), [SESSION]: signedIn('user_2') })), null, 'not a string');
        assert.strictEqual(storedLocale(storageWith({})), null, 'nothing stored');
        assert.strictEqual(storedLocale(storageWith({ [USER_OPTIONS]: '{not json' })), null, 'unreadable');
    });
});

module('Unit | Utility | intl-polyfills', function () {
    test('language tags reduce to their base language', function (assert) {
        assert.strictEqual(langOf('mn-MN'), 'mn');
        assert.strictEqual(langOf('pt_br'), 'pt');
        assert.strictEqual(langOf(), 'en');
        assert.true(isValidLang('fil'));
        assert.false(isValidLang('english'));
        assert.false(isValidLang(undefined));
    });

    test('loadOnce shares a load per key, and forgets one that failed', async function (assert) {
        const calls = [];
        let fail = true;
        const load = loadOnce((key) => {
            calls.push(key);
            return fail ? Promise.reject(new Error(`no ${key}`)) : Promise.resolve(key.toUpperCase());
        });

        const first = load('mn');
        assert.strictEqual(load('mn'), first, 'a second caller shares the running load');
        await assert.rejects(first, /no mn/);

        fail = false;
        assert.strictEqual(await load('mn'), 'MN', 'the failed load was forgotten and is asked for again');
        assert.strictEqual(await load('mn'), 'MN');
        assert.strictEqual(await load('uz'), 'UZ', 'each key loads on its own');
        assert.deepEqual(calls, ['mn', 'mn', 'uz']);
    });

    test('nothing loads for languages Intl formats already', function (assert) {
        assert.strictEqual(ensureIntlLanguages(['en-us', 'en']), null, 'a caller can stay synchronous');
    });

    test('a language Intl cannot format loads, after which it formats', async function (assert) {
        assert.true(await polyfillIntl(), 'Intl is replaced by the polyfills');
        assert.true(canFormat('mn'));
        assert.strictEqual(Intl.NumberFormat.supportedLocalesOf(['mn']).length, 1);
        assert.strictEqual(ensureIntlLanguages(['mn-mn']), null, 'loaded once');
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
        await polyfillIntl();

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
        await polyfillIntl();

        const instant = new Date(Date.UTC(2026, 11, 11, 7, 25));
        const hour = (options) => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', ...options }).format(instant));

        assert.strictEqual(hour({}), instant.getHours(), 'without a zone, the hour on the clock');
        assert.strictEqual(hour({ timeZone: 'Asia/Ulaanbaatar' }), 15);
        assert.strictEqual(hour({ timeZone: 'America/New_York' }), 2);
        assert.strictEqual(hour({ timeZone: 'Etc/GMT-8' }), 15);
    });
});
