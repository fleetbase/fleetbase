import { module, test } from 'qunit';
import { loadLocaleFile, localeMessages, normalizeLocale } from '@fleetbase/console/utils/locale-files';

const script = (code) => URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));

/** A page whose meta tag names these files. The scripts run in the real one. */
function pageWith(addresses) {
    const meta = { content: typeof addresses === 'string' ? addresses : JSON.stringify(addresses) };
    return {
        querySelector: () => meta,
        createElement: (name) => document.createElement(name),
        head: document.head,
    };
}

module('Unit | Utility | locale-files', function (hooks) {
    hooks.beforeEach(function () {
        this.locales = window.fleetbaseLocales;
        window.fleetbaseLocales = {};
    });

    hooks.afterEach(function () {
        window.fleetbaseLocales = this.locales;
    });

    test('locales are named the way ember-intl names them', function (assert) {
        assert.strictEqual(normalizeLocale(' de_DE '), 'de-de');
    });

    test('there is nothing to load for English, an unknown language or a page without addresses', function (assert) {
        const doc = pageWith({ 'xx-xx': 'x.js' });
        assert.strictEqual(loadLocaleFile('en-us', { doc }), null);
        assert.strictEqual(loadLocaleFile('constructor-less', { doc: { querySelector: () => null } }), null);
        assert.strictEqual(loadLocaleFile('xx-xx', { doc: pageWith('{broken') }), null);
    });

    test('a language loads once, also for two who ask together', async function (assert) {
        const doc = pageWith({ 'xx-xx': script(`window.fleetbaseLocales['xx-xx'] = { hello: 'Hallo' };`) });

        const first = loadLocaleFile('xx-XX', { doc });
        assert.strictEqual(loadLocaleFile('xx-xx', { doc }), first);
        await first;

        assert.deepEqual(localeMessages('xx_xx'), { hello: 'Hallo' });
        assert.strictEqual(loadLocaleFile('xx-xx', { doc }), null, 'a caller can stay synchronous now');
    });

    test('a failed download is told and can be tried again', async function (assert) {
        await assert.rejects(loadLocaleFile('xx-xx', { doc: pageWith({ 'xx-xx': 'blob:gone' }) }), /could not load/);
        await assert.rejects(loadLocaleFile('xx-xx', { doc: pageWith({ 'xx-xx': script('') }) }), /not a language file/);
        assert.strictEqual(document.querySelector('script[src="blob:gone"]'), null, 'no tag is left behind');

        await loadLocaleFile('xx-xx', { doc: pageWith({ 'xx-xx': script(`window.fleetbaseLocales['xx-xx'] = {};`) }) });
        assert.deepEqual(localeMessages('xx-xx'), {});
    });

    test('a download that does not end counts as failed', async function (assert) {
        const doc = pageWith({ 'xx-xx': 'never.js' });
        doc.head = { appendChild() {} };

        await assert.rejects(loadLocaleFile('xx-xx', { doc, timeout: 5 }), /no answer within 5 ms/);
    });
});
