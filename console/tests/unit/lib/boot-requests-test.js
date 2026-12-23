import { module, test } from 'qunit';
import config from '@fleetbase/console/config/environment';
import { run, bootConfig } from '@fleetbase/console/tests/helpers/boot-requests';

const API = 'https://api.test/int/v1';
const REGISTRY = 'https://api.test/~registry/v1/engines';

module('Unit | Lib | boot-requests', function () {
    test('the page says where the API is, as the console has it', async function (assert) {
        const { namespace, ...settings } = await bootConfig();
        assert.strictEqual(namespace, config.API.namespace);
        // The host is not compared: fleetbase.config.json may have replaced it in the console.
        assert.true('host' in settings);
        assert.strictEqual(settings.version, config.APP.version);
        assert.strictEqual(settings.disableRuntimeConfig, config.APP.disableRuntimeConfig);
        assert.false(settings.isProduction);
    });

    test('signed out it asks for the engines and whether this is a new installation, without a header that needs a preflight', async function (assert) {
        const { asked } = await run({ path: '/auth/login' });

        assert.deepEqual(Object.keys(asked), [`${REGISTRY}/runtime`, `${API}/onboard/should-onboard`]);
        assert.deepEqual(asked[`${REGISTRY}/runtime`], { credentials: 'same-origin', headers: {} });
        assert.deepEqual(asked[`${API}/onboard/should-onboard`], { credentials: 'include', headers: {} });
    });

    test('a public page only needs the engines', async function (assert) {
        const { asked } = await run({ path: '/track-order' });
        assert.deepEqual(Object.keys(asked), [`${REGISTRY}/runtime`]);
    });

    test('signed in it asks for the person too', async function (assert) {
        const storage = { 'ember_simple_auth-session': { authenticated: { token: 'abc', user: 'u1' } } };
        const { asked, early } = await run({ path: '/fleet-ops', storage });

        assert.deepEqual(Object.keys(asked), [`${REGISTRY}/runtime`, REGISTRY, ...['auth/session', 'users/me', 'auth/organizations', 'settings/branding'].map((path) => `${API}/${path}`)]);
        assert.ok(Object.values(asked).every(({ headers }) => headers.Authorization === 'Bearer abc'));
        assert.strictEqual(early[`${API}/users/me`].token, 'abc');
    });

    test('in the sandbox it leaves out what differs there', async function (assert) {
        const storage = {
            'ember_simple_auth-session': { authenticated: { token: 'abc', user: 'u1' } },
            '@fleetbase/storage:user-options': { 'u1:sandbox': true },
        };
        const { asked } = await run({ path: '/', storage });
        assert.deepEqual(Object.keys(asked), [`${REGISTRY}/runtime`, REGISTRY, `${API}/auth/session`]);
    });

    test('the API of fleetbase.config.json is used, from the last visit when that is recent', async function (assert) {
        const config = { disableRuntimeConfig: false };
        const file = { API_HOST: 'https://own.test' };
        const first = await run({ path: '/auth', config, answers: { '/fleetbase.config.json': file } });
        assert.deepEqual(Object.keys(first.asked), ['/fleetbase.config.json', 'https://own.test/~registry/v1/engines/runtime', 'https://own.test/int/v1/onboard/should-onboard']);

        const storage = { fleetbase_runtime_config: { config: file, timestamp: Date.now() } };
        const next = await run({ path: '/auth', config, storage, version: '1.0.0' });
        assert.strictEqual(Object.keys(next.asked)[0], 'https://own.test/~registry/v1/engines/runtime');
    });

    test('it preloads the files of the engines that are not built in', async function (assert) {
        const engines = [
            { name: '@a/built-in', baseUrl: '/r/built-in/', routes: 'routes.js' },
            { name: '@a/late', baseUrl: 'https://cdn.test/late/', routes: 'routes.js', extension: 'extension.js', hostApp: null },
        ];
        const { preloaded } = await run({ path: '/auth', answers: { [`${REGISTRY}/runtime`]: { engines } }, builtIn: ['@a/built-in'] });
        assert.deepEqual(preloaded, ['https://cdn.test/late/routes.js', 'https://cdn.test/late/extension.js']);
    });

    test('it never stops the console', async function (assert) {
        assert.deepEqual((await run({ path: '/', config: null })).asked, {});
        assert.ok(await run({ path: '/auth', storage: { 'ember_simple_auth-session': '{broken' } }), 'broken storage');
        assert.ok(await run({ path: '/auth', isOffline: true }), 'nobody answers');
    });
});
