import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminPushSettingsComponent from '@fleetbase/console/components/admin/push-settings';

/** Lets the component's native promise chains (which settled() does not track) resolve. */
async function flush(times = 3) {
    for (let i = 0; i < times; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
}

const APN = { key_id: 'ABC123DEFG', team_id: 'DEF123GHIJ', app_bundle_id: 'com.example.app', private_key_file_id: 'file-1', private_key_path: 'apn/key.p8', production: true };

module('Integration | Component | admin/push-settings', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.load = () => Promise.resolve({ apn: APN, firebase: { credentials: { project_id: 'acme-app' }, credentials_file_id: 'file-2' } });
        this.post = () => Promise.resolve({ status: 'ok', message: 'Delivered.' });

        class FetchStub extends Service {
            get(path) {
                context.requests.push({ method: 'get', path });
                return context.load();
            }
            post(path, payload) {
                context.requests.push({ method: 'post', path, payload });
                return context.post(path);
            }
        }
        class NotificationsStub extends Service {
            successes = [];
            errors = [];
            success(message) {
                this.successes.push(message);
            }
            serverError(error) {
                this.errors.push(error.message);
            }
        }
        this.owner.register('service:fetch', FetchStub);
        this.owner.register('service:notifications', NotificationsStub);
        this.notifications = () => this.owner.lookup('service:notifications');

        const captured = captureComponent(this.owner, 'admin/push-settings', AdminPushSettingsComponent);
        this.build = async () => {
            await render(hbs`<Admin::PushSettings />`);
            await flush();
            return captured.instance;
        };
    });

    test('configured providers are rows with Edit and Test', async function (assert) {
        const component = await this.build();

        assert.false(component.isLoading);
        assert.deepEqual(
            component.rows.map(({ key, state, sub, pill }) => [key, state, sub, pill.label]),
            [
                ['apn', 'ready', 'com.example.app · Team DEF123GHIJ · Production', 'Configured'],
                ['firebase', 'ready', 'Project acme-app · Service account key', 'Configured'],
            ]
        );
        assert.dom('[data-test-push-provider="apn"]').containsText('Configured');
        assert.dom('[data-test-push-test="apn"]').exists();
        assert.deepEqual(component.changes, []);
    });

    test('a provider never set up is off; a partial Apple key is incomplete', async function (assert) {
        this.load = () => Promise.resolve({ apn: null, firebase: null });
        const component = await this.build();

        assert.deepEqual(
            component.rows.map(({ state, sub, pill }) => [state, sub, pill.tone, pill.label]),
            [
                ['off', 'iOS apps · not set up', null, 'Off'],
                ['off', 'Android and web · not set up', null, 'Off'],
            ]
        );
        assert.dom('[data-test-push-edit="apn"]').hasText('Set up');

        component.setApnField('key_id', { target: { value: 'KEY' } });
        component.toggleApnProduction(false);
        assert.deepEqual([component.rows[0].state, component.rows[0].sub, component.rows[0].pill.label], ['incomplete', 'Sandbox · missing fields', 'Incomplete']);

        component.apn = { key_id: 'K', team_id: 'T', app_bundle_id: 'B', private_key_content: '-----BEGIN' };
        assert.strictEqual(component.apnState, 'ready', 'pasted key content counts as a key');
        component.apn = { key_id: 'K', team_id: 'T', app_bundle_id: 'B', private_key_path: 'apn/key.p8' };
        assert.strictEqual(component.apnState, 'ready', 'a stored key path counts as a key');
        component.apn = null;
        assert.strictEqual(component.apnState, 'off', 'no Apple config at all is off');
        assert.strictEqual(component.rows[0].sub, 'iOS apps · not set up');
    });

    test("Firebase's credentials: an object, JSON text, a file, or nothing usable", async function (assert) {
        const component = await this.build();

        component.firebase = { credentials: { client_email: 'x' } };
        assert.strictEqual(component.firebaseState, 'ready');
        assert.strictEqual(component.firebaseProject, null, 'an object without a project');
        assert.strictEqual(component.rows[1].sub, 'Service account key');

        component.firebase = { credentials: {} };
        assert.strictEqual(component.firebaseState, 'off', 'an empty object is no credentials');

        component.firebase = { credentials: '{"project_id":"text-project"}' };
        assert.strictEqual(component.firebaseProject, 'text-project');
        component.firebase = { credentials: '{"type":"service_account"}' };
        assert.strictEqual(component.firebaseProject, null, 'JSON without a project');
        component.firebase = { credentials: '{not json' };
        assert.strictEqual(component.firebaseProject, null, 'text that is not JSON');
        assert.strictEqual(component.firebaseState, 'ready');
        component.firebase = { credentials: '   ' };
        assert.strictEqual(component.firebaseState, 'off', 'blank text is no credentials');

        component.firebase = { credentials: '', credentials_file_id: 'file-3', credentials_file: { original_filename: 'service-account.json' } };
        assert.strictEqual(component.firebaseState, 'ready');
        assert.strictEqual(component.firebaseProject, null);
        assert.strictEqual(component.rows[1].sub, 'service-account.json', 'an uploaded file by its name');

        component.firebase = null;
        assert.strictEqual(component.firebaseState, 'off');
        assert.strictEqual(component.firebaseProject, null);
    });

    test('Edit opens the sheet; edits are named in the save bar, discarded or saved without the file objects', async function (assert) {
        const component = await this.build();
        assert.strictEqual(component.editingRow, null);

        component.toggleTest('apn');
        await click('[data-test-push-edit="apn"]');
        assert.strictEqual(component.editingRow.key, 'apn');
        assert.strictEqual(component.testingProvider, null, 'editing closes the test');
        assert.dom('[data-test-push-sheet="apn"]').exists();
        assert.dom('#push-apn-key-id').hasValue('ABC123DEFG');

        component.setApnField('team_id', { target: { value: 'NEWTEAM' } });
        component.firebase = { ...component.firebase, credentials: { project_id: 'other' } };
        assert.deepEqual(component.changes, ['Apple (APNs)', 'Firebase (FCM)']);

        component.discard();
        assert.deepEqual(component.changes, []);
        assert.strictEqual(component.editing, null);
        assert.strictEqual(component.apn.team_id, 'DEF123GHIJ');

        component.edit('firebase');
        await settled();
        assert.dom('[data-test-push-sheet="firebase"]').containsText('acme-app');
        component.closeEditor();
        assert.strictEqual(component.editing, null);

        component.apn = { ...component.apn, private_key_file: { id: 'file-1', original_filename: 'key.p8' } };
        await component.saveAll.perform();
        const { path, payload } = this.requests.at(-1);
        assert.strictEqual(path, 'settings/notification-channels-config');
        assert.notOk('private_key_file' in payload.apn, 'the file object stays in the sheet');
        assert.strictEqual(payload.apn.key_id, 'ABC123DEFG');
        assert.deepEqual(this.notifications().successes, ['Push settings saved.']);

        this.post = () => Promise.reject(new Error('save failed'));
        await component.saveAll.perform();
        assert.deepEqual(this.notifications().errors, ['save failed']);
    });

    test("a test goes to the tested provider alone, with that provider's token", async function (assert) {
        const component = await this.build();
        assert.strictEqual(component.testingRow, null);
        assert.strictEqual(component.testToken, null);

        await component.sendTest.perform();
        assert.strictEqual(this.requests.length, 1, 'no provider chosen, nothing is sent');

        await click('[data-test-push-test="firebase"]');
        assert.dom('[data-test-push-test-popover]').exists();
        component.setTestValue('fcmToken', { target: { value: 'fcm-device' } });
        component.setTestValue('apnToken', { target: { value: 'apn-device' } });
        assert.strictEqual(component.testToken, 'fcm-device');

        await component.sendTest.perform();
        let { payload } = this.requests.at(-1);
        assert.strictEqual(payload.fcmToken, 'fcm-device');
        assert.strictEqual(payload.apnToken, null);
        assert.ok(component.testSucceeded);
        assert.ok(/^\d+\.\d$/.test(component.testTook));
        await settled();
        assert.dom('[data-test-push-test-result]').containsText('Delivered.');

        component.toggleTest('apn');
        assert.strictEqual(component.testResponse, null, 'switching providers clears the result');
        assert.strictEqual(component.testTook, null);
        this.post = () => Promise.reject(new Error('BadDeviceToken'));
        await component.sendTest.perform();
        payload = this.requests.at(-1).payload;
        assert.strictEqual(payload.apnToken, 'apn-device');
        assert.strictEqual(payload.fcmToken, null);
        assert.false(component.testSucceeded);
        assert.strictEqual(component.testResponse.message, 'BadDeviceToken');

        this.post = () => Promise.reject(null);
        await component.sendTest.perform();
        assert.strictEqual(component.testResponse.message, 'The test could not be sent.');

        component.toggleTest('apn');
        assert.strictEqual(component.testingProvider, null);
    });

    test('a test without any Apple or Firebase config still sends empty ones', async function (assert) {
        const component = await this.build();
        component.toggleTest('apn');
        component.apn = undefined;
        component.firebase = null;

        await component.sendTest.perform();
        const { payload } = this.requests.at(-1);
        assert.deepEqual(payload.apn, {});
        assert.deepEqual(payload.firebase, {});
        assert.deepEqual(component.current, {
            apn: { key_id: null, team_id: null, app_bundle_id: null, private_key_file_id: null, private_key_path: null, production: null },
            firebase: { credentials: null, credentials_file_id: null, credentials_file_path: null },
        });
    });

    test('an empty answer keeps the blank form; a failed load is reported', async function (assert) {
        this.load = () => Promise.resolve(null);
        const component = await this.build();
        assert.strictEqual(component.apn.key_id, '');
        assert.deepEqual(component.changes, []);
        assert.ok(component.saved, 'the blank form is the baseline');
    });

    test('a failed load is reported and leaves no baseline', async function (assert) {
        this.load = () => Promise.reject(new Error('load failed'));
        const component = await this.build();

        assert.deepEqual(this.notifications().errors, ['load failed']);
        assert.strictEqual(component.saved, null);
        assert.deepEqual(component.changes, [], 'without a baseline there is nothing to save');
        assert.false(component.isLoading);
    });
});
