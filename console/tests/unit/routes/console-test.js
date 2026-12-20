import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import Service from '@ember/service';

module('Unit | Route | console', function (hooks) {
    setupTest(hooks);

    let restores;
    hooks.beforeEach(function () {
        restores = 0;
        this.owner.register(
            'service:workspace',
            class WorkspaceStub extends Service {
                restore() {
                    restores++;
                }
            }
        );
    });

    test('beforeModel requires authentication then resolves the current user', async function (assert) {
        const calls = [];

        class SessionStub extends Service {
            isAuthenticated = true;
            requireAuthentication(transition, routeName) {
                calls.push(['requireAuthentication', routeName]);
            }
            promiseCurrentUser() {
                calls.push(['promiseCurrentUser']);
                return 'current-user';
            }
        }
        this.owner.register('service:session', SessionStub);

        const route = this.owner.lookup('route:console');
        const executed = [];
        route.hookService.execute = (name) => executed.push(name);
        route.store.findRecord = (type, id) => {
            calls.push(['findRecord', type, id]);
            return Promise.resolve(`${type}:${id}`);
        };

        const result = await route.beforeModel({});

        assert.deepEqual(calls, [['requireAuthentication', 'auth.login'], ['findRecord', 'brand', 1], ['promiseCurrentUser']], 'the branding loads alongside the user');
        assert.strictEqual(result, 'current-user');
        assert.deepEqual(executed, ['console:before-model'], 'the before-model hook fires');
    });

    test('beforeModel skips loading the user when the session is unauthenticated', async function (assert) {
        class SessionStub extends Service {
            isAuthenticated = false;
            requireAuthentication() {}
            promiseCurrentUser() {
                throw new Error('should not load a user without a session');
            }
        }
        this.owner.register('service:session', SessionStub);

        const route = this.owner.lookup('route:console');
        route.hookService.execute = () => {};

        assert.strictEqual(await route.beforeModel({}), undefined);
    });

    test('beforeModel applies a ?layout= override before authenticating', async function (assert) {
        const order = [];
        class SessionStub extends Service {
            isAuthenticated = false;
            requireAuthentication() {
                order.push('requireAuthentication');
            }
        }
        this.owner.register('service:session', SessionStub);

        const route = this.owner.lookup('route:console');
        route.hookService.execute = () => {};
        route.consoleLayout.applyOverride = (value) => order.push(['applyOverride', value]);
        route.consoleLayout.syncShell = () => order.push('syncShell');

        await route.beforeModel({ to: { queryParams: { layout: 'classic' } } });
        await route.beforeModel({});

        assert.deepEqual(order, [['applyOverride', 'classic'], 'syncShell', 'requireAuthentication', ['applyOverride', null], 'syncShell', 'requireAuthentication']);
    });

    test('afterModel and didTransition fire their universe hooks', async function (assert) {
        const route = this.owner.lookup('route:console');
        const executed = [];
        route.hookService.execute = (name) => executed.push(name);

        await route.afterModel({}, {});
        route.didTransition();

        assert.deepEqual(executed, ['console:after-model', 'console:did-transition']);
    });

    test('afterModel names the modules the console started without, once', async function (assert) {
        const route = this.owner.lookup('route:console');
        const said = [];
        const key = 'fleetbase:unavailable-modules';
        const before = window.sessionStorage.getItem(key);
        window.sessionStorage.removeItem(key);
        route.hookService.execute = () => {};
        route.notifications.warning = (message) => said.push(message);
        route.extensionManager.bootState.unavailableExtensions = [{ name: '@acme/pallet-engine', label: 'Pallet', reason: 'failed' }];

        try {
            await route.afterModel({}, { promise: Promise.resolve() });
            await route.afterModel({}, {});
        } finally {
            route.extensionManager.bootState.unavailableExtensions = [];
            window.sessionStorage.removeItem(key);
            if (before !== null) {
                window.sessionStorage.setItem(key, before);
            }
        }

        assert.strictEqual(said.length, 1);
        assert.true(said[0].includes('Pallet'));
    });

    test('afterModel restores the taskbar workspaces once the user is loaded', async function (assert) {
        const route = this.owner.lookup('route:console');
        route.hookService.execute = () => {};

        await route.afterModel({}, {});
        assert.strictEqual(restores, 1, 'the canvas restores its workspaces');

        route.consoleLayout.switchTo('classic');
        await route.afterModel({}, {});
        assert.strictEqual(restores, 1, 'the classic layout does not');
    });

    test('model takes the branding request beforeModel started, once', async function (assert) {
        class SessionStub extends Service {
            isAuthenticated = true;
            requireAuthentication() {}
            promiseCurrentUser() {}
        }
        this.owner.register('service:session', SessionStub);
        const route = this.owner.lookup('route:console');
        route.hookService.execute = () => {};
        let requests = 0;
        route.store.findRecord = (type, id) => Promise.resolve(`${type}:${id}:${++requests}`);

        await route.beforeModel({});
        assert.strictEqual(requests, 1, 'requested before the user resolves');

        assert.strictEqual(await route.model(), 'brand:1:1', 'the same request, not a second one');
        assert.strictEqual(await route.model(), 'brand:1:2', 'a later model() (a refresh) asks again');
    });

    test('a branding request that fails early is not an unhandled rejection', async function (assert) {
        class SessionStub extends Service {
            isAuthenticated = true;
            requireAuthentication() {}
            promiseCurrentUser() {}
        }
        this.owner.register('service:session', SessionStub);
        const route = this.owner.lookup('route:console');
        route.hookService.execute = () => {};
        route.store.findRecord = () => Promise.reject(new Error('brand unavailable'));

        await route.beforeModel({});
        await new Promise((resolve) => setTimeout(resolve, 0));

        assert.strictEqual(await route.model(), null, 'the console opens without it');
    });

    test('an install that is not configured is still reported by model()', async function (assert) {
        const route = this.owner.lookup('route:console');
        route.store.findRecord = () => Promise.reject({ error: 'fleetbase_not_configured' });

        await assert.rejects(route.model());
    });

    test('model loads the brand record', async function (assert) {
        const route = this.owner.lookup('route:console');
        route.store.findRecord = (type, id) => Promise.resolve(`${type}:${id}`);

        assert.strictEqual(await route.model(), 'brand:1');
    });

    test('afterModel goes back to a waiting OAuth request unless a hook redirected', async function (assert) {
        const route = this.owner.lookup('route:console');
        route.hookService.execute = () => {};
        let resumed = 0;
        route.oauthAuthorization.resume = () => resumed++;

        await route.afterModel({}, { isAborted: true });
        assert.strictEqual(resumed, 0, 'a hook already sent the user elsewhere');

        await route.afterModel({}, { isAborted: false });
        assert.strictEqual(resumed, 1);
    });

    test('a split pane leaves the taskbar workspaces and OAuth requests to the main page', async function (assert) {
        this.owner.register('config:split-pane', { url: '/fleet-ops' }, { instantiate: false });
        const route = this.owner.lookup('route:console');
        route.hookService.execute = () => {};
        let resumed = 0;
        route.oauthAuthorization.resume = () => resumed++;

        await route.afterModel({}, { isAborted: false });
        assert.strictEqual(restores, 0, 'no workspace restore');
        assert.strictEqual(resumed, 0, 'no OAuth resume');
    });
});
