import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminRealtimeSettingsComponent from '@fleetbase/console/components/admin/realtime-settings';
import { formatDateTime } from '@fleetbase/console/components/admin/database-backups';

/** Lets the component's native promise chains (which settled() does not track) resolve. */
async function flush(times = 4) {
    for (let i = 0; i < times; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
}

const SETTINGS = {
    enabled: true,
    mode: 'log',
    token_ttl: 900,
    origins: 'console.example.com:*',
    publisher_origin: 'https://api.example.com',
    key_configured: true,
    sources: { enabled: 'setting', mode: 'env', token_ttl: 'env', origins: 'setting', publisher_origin: 'env' },
};

module('Integration | Component | admin/realtime-settings', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.response = {
            settings: SETTINGS,
            status: { clients: 4, pending_clients: 2, config: { enabled: true, mode: 'log', source: 'api', last_sync_at: '2026-12-02T10:00:00Z' }, denials: [] },
        };
        this.fail = false;

        const exhausted = () => ({
            [Symbol.asyncIterator]() {
                return { next: () => Promise.resolve({ done: true, value: undefined }) };
            },
        });
        class SocketStub extends Service {
            instance() {
                return { listener: exhausted, subscribe: () => Object.assign(exhausted(), { listener: exhausted, close() {} }) };
            }
        }
        class FetchStub extends Service {
            get(path) {
                context.requests.push({ method: 'get', path });
                return context.fail ? Promise.reject(new Error('load failed')) : Promise.resolve(context.response);
            }
            post(path, payload) {
                context.requests.push({ method: 'post', path, payload });
                return Promise.resolve({ status: 'ok', message: 'Published.' });
            }
        }
        class NotificationsStub extends Service {
            success() {}
            error() {}
            serverError() {}
        }
        class CurrentUserStub extends Service {
            id = 'user-1';
        }
        this.owner.register('service:socket', SocketStub);
        this.owner.register('service:fetch', FetchStub);
        this.owner.register('service:notifications', NotificationsStub);
        this.owner.register('service:current-user', CurrentUserStub);

        const captured = captureComponent(this.owner, 'admin/realtime-settings', AdminRealtimeSettingsComponent);
        this.build = async () => {
            await render(hbs`<Admin::RealtimeSettings />`);
            await flush();
            return captured.instance;
        };
    });

    test('the socket server: status, connections, what it runs and its last sync', async function (assert) {
        const component = await this.build();

        assert.false(component.isFirstLoad);
        assert.true(component.reachable);
        assert.strictEqual(component.statusSub, 'Reachable from the API');
        assert.strictEqual(component.connectionsLabel, '4 (+2 connecting)');
        assert.strictEqual(component.runningLabel, 'On, Log only');
        assert.strictEqual(component.runningSub, 'From the API');
        assert.strictEqual(component.lastSyncValue, formatDateTime('2026-12-02T10:00:00Z'));
        assert.dom('[data-test-socket-reachable="yes"]').containsText('Reachable');
        assert.dom('[data-test-socket-connections]').containsText('4 (+2 connecting)');

        component.status = { clients: 3, config: { enabled: false, mode: 'custom', source: 'env' } };
        assert.strictEqual(component.connectionsLabel, '3', 'no one connecting, only the count');
        assert.strictEqual(component.runningLabel, 'Off, custom', 'an unknown mode by its name');
        assert.strictEqual(component.runningSub, 'From its environment');
        assert.strictEqual(component.lastSyncValue, 'Never');

        component.status = { config: { enabled: true } };
        assert.strictEqual(component.connectionsLabel, '0');
        assert.strictEqual(component.runningLabel, 'On, default');

        component.status = { clients: 1 };
        assert.strictEqual(component.runningLabel, '—', 'an older server reports no config');
        assert.strictEqual(component.runningSub, 'Not reported by this socket server version');
        assert.strictEqual(component.lastSyncValue, '—');
    });

    test('an unreachable server says why', async function (assert) {
        this.response = { settings: SETTINGS, status: null, status_error: 'connect ECONNREFUSED' };
        const component = await this.build();

        assert.false(component.reachable);
        assert.strictEqual(component.statusSub, 'connect ECONNREFUSED');
        assert.strictEqual(component.connectionsLabel, '—');
        assert.strictEqual(component.runningSub, 'What the socket server runs');
        assert.dom('[data-test-socket-reachable="no"]').containsText('Not reachable');

        component.statusError = null;
        assert.strictEqual(component.statusSub, 'No status was returned');
    });

    test('each setting shows the environment until overridden; edits are named in the save bar', async function (assert) {
        const component = await this.build();

        assert.deepEqual(component.effective, { enabled: 'On', mode: 'Log only', token_ttl: '900 s', origins: 'console.example.com:*', publisher_origin: 'https://api.example.com' });
        assert.strictEqual(component.modeSub, 'Would-be denials are logged, nothing is denied', 'an inherited mode describes the environment one');
        assert.deepEqual(component.changes, []);

        component.override('mode');
        component.selectMode({ target: { value: 'enforce' } });
        assert.strictEqual(component.modeSub, 'Unauthorized subscriptions and client publishing are refused', 'an overridden mode describes the chosen one');
        component.override('token_ttl');
        component.set('tokenTtl', { target: { value: '600' } });
        component.useEnvironment('origins');
        assert.deepEqual(component.changes, ['Mode', 'Token lifetime', 'Allowed origins']);

        component.setMode('unknown');
        assert.strictEqual(component.modeSub, 'What happens to subscriptions the API does not authorize');

        component.discard();
        assert.deepEqual(component.changes, [], 'discard brings back what was loaded');
        assert.true(component.inherits.mode);

        component.settings = {};
        assert.deepEqual(component.effective, { enabled: 'Off', mode: 'Server default', token_ttl: 'Server default', origins: 'Server default', publisher_origin: 'Server default' });
        component.settings = { mode: 'strict' };
        assert.strictEqual(component.effective.mode, 'strict');
        await settled();
    });

    test('before anything loads there is nothing to save, and discard falls back to an empty answer', async function (assert) {
        this.fail = true;
        const component = await this.build();

        assert.true(component.isFirstLoad);
        assert.deepEqual(component.changes, []);
        assert.deepEqual(component.effective.mode, 'Server default');

        component.discard();
        assert.deepEqual(component.settings, {});
        assert.strictEqual(component.saved, null, 'discard does not set a baseline');
    });

    test('the test console folds events onto one line, and the test result shows', async function (assert) {
        const component = await this.build();

        component.events = [
            { time: '12-02 10:00', color: 'green', content: '{\n  "a": 1\n}' },
            { time: '12-02 10:01', color: 'red', content: 'refused' },
            { time: '12-02 10:02', color: 'blue', content: 'subscribed' },
            { time: '12-02 10:03', color: 'purple', content: null },
        ];
        assert.deepEqual(
            component.eventRows.map(({ tone, line }) => [tone, line]),
            [
                ['ok', '{ "a": 1 }'],
                ['crit', 'refused'],
                ['info', 'subscribed'],
                ['info', ''],
            ]
        );
        await settled();
        assert.dom('[data-test-socket-event]').exists({ count: 4 });

        assert.strictEqual(component.testResult, null);
        component.testResponse = { status: 'ok', message: 'Published.' };
        assert.deepEqual(component.testResult, { passed: true, label: 'Sent', tone: 'ok', message: 'Published.' });
        component.testResponse = { status: 'error', message: 'No route.' };
        assert.deepEqual(component.testResult, { passed: false, label: 'Failed', tone: 'crit', message: 'No route.' });
        await settled();
        assert.dom('[data-test-socket-test-message]').hasText('Failed');
    });
});
