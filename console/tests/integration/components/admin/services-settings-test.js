import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminServicesSettingsComponent from '@fleetbase/console/components/admin/services-settings';

/** Lets the component's native promise chains (which settled() does not track) resolve. */
async function flush(times = 3) {
    for (let i = 0; i < times; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
}

module('Integration | Component | admin/services-settings', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.config = { awsKey: 'AKIAIOSFODNN7EXAMPLE', awsSecret: 'secret', awsRegion: null, sentryDsn: 'https://key@o0.ingest.sentry.io/0', ipinfoApiKey: null };
        this.post = () => Promise.resolve({ status: 'ok', message: 'Event sent.' });
        this.configValue = () => Promise.resolve(this.config);

        class FetchStub extends Service {
            get(path) {
                context.requests.push({ method: 'get', path });
                return context.configValue();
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
        this.owner.setupRouter();

        const captured = captureComponent(this.owner, 'admin/services-settings', AdminServicesSettingsComponent);
        this.build = async () => {
            await render(hbs`<Admin::ServicesSettings />`);
            await flush();
            return captured.instance;
        };
    });

    test('each service is a row with its state; AWS shows its region and a masked key', async function (assert) {
        const component = await this.build();

        assert.deepEqual(
            component.rows.map(({ key, configured, sub }) => [key, configured, sub]),
            [
                ['aws', true, 'S3 storage, SES email and SNS text messages · us-east-1 · AKIA••••MPLE'],
                ['sentry', true, 'Error reporting for the API and console'],
                ['ipinfo', false, 'Locates sign-ins and API requests by IP address'],
            ]
        );
        assert.dom('[data-test-service="aws"]').containsText('Configured');
        assert.dom('[data-test-service="ipinfo"]').containsText('Not set').containsText('Set up');

        component.awsRegion = 'eu-west-1';
        component.awsKey = 'short';
        assert.strictEqual(component.rows[0].sub, 'S3 storage, SES email and SNS text messages · eu-west-1 · ••••••••', 'a short key is only dots');
    });

    test('Edit opens the service in a sheet; edits wait in the save bar', async function (assert) {
        const component = await this.build();
        assert.strictEqual(component.editingRow, null);
        assert.deepEqual(component.editingFields, []);
        assert.deepEqual(component.changes, []);

        await click('[data-test-service-edit="aws"]');
        assert.strictEqual(component.editingRow.key, 'aws');
        assert.deepEqual(
            component.editingFields.map(({ property, value, secret }) => [property, value, Boolean(secret)]),
            [
                ['awsKey', 'AKIAIOSFODNN7EXAMPLE', false],
                ['awsSecret', 'secret', true],
                ['awsRegion', null, false],
            ]
        );
        assert.dom('[data-test-service-sheet="aws"]').exists();
        assert.dom('[data-test-service-field="awsSecret"]').hasAttribute('type', 'password');

        component.set('awsRegion', { target: { value: 'eu-west-1' } });
        component.set('ipinfoApiKey', { target: { value: 'ipkey' } });
        assert.deepEqual(component.changes, ['AWS', 'IPInfo']);

        component.discard();
        assert.deepEqual(component.changes, []);
        assert.strictEqual(component.editing, null, 'discard closes the sheet');

        component.edit('sentry');
        component.closeEditor();
        assert.strictEqual(component.editing, null);
    });

    test('saving sends every service value, then the bar clears', async function (assert) {
        const component = await this.build();
        component.edit('aws');
        component.set('awsRegion', { target: { value: 'eu-west-1' } });

        await component.saveAll.perform();
        const { path, payload } = this.requests.at(-1);
        assert.strictEqual(path, 'settings/services-config');
        assert.deepEqual(payload.aws, { key: 'AKIAIOSFODNN7EXAMPLE', secret: 'secret', region: 'eu-west-1' });
        assert.deepEqual(payload.sentry, { dsn: 'https://key@o0.ingest.sentry.io/0' });
        assert.deepEqual(component.changes, []);
        assert.strictEqual(component.editing, null);
        assert.deepEqual(this.notifications().successes, ['Services saved.']);

        this.post = () => Promise.reject(new Error('save failed'));
        await component.saveAll.perform();
        assert.deepEqual(this.notifications().errors, ['save failed']);
    });

    test("Sentry's test sends an event and says how long it took", async function (assert) {
        const component = await this.build();

        await click('[data-test-service-test="sentry"]');
        assert.strictEqual(component.testing, 'sentry');
        assert.dom('[data-test-service-test-popover]').exists();
        assert.notOk(component.testSucceeded);

        await component.sendTest.perform();
        assert.ok(component.testSucceeded);
        assert.ok(/^\d+\.\d$/.test(component.testTook), 'the time is in seconds with one decimal');
        await settled();
        assert.dom('[data-test-service-test-popover]').containsText('Event sent.');

        component.sentryTestResponse = { status: 'error', message: 'Bad DSN.' };
        assert.false(component.testSucceeded);

        component.edit('aws');
        assert.strictEqual(component.testing, null, 'editing closes the test');
        component.toggleTest('sentry');
        component.toggleTest('sentry');
        assert.strictEqual(component.testing, null, 'the second toggle closes it');
        assert.strictEqual(component.sentryTestResponse, null);
    });

    test('while the settings load there is nothing to save', async function (assert) {
        let answer;
        const config = this.config;
        this.configValue = () => new Promise((resolve) => (answer = () => resolve(config)));
        const component = await this.build();

        assert.strictEqual(component.saved, null);
        assert.deepEqual(component.changes, []);

        answer();
        await flush();
        assert.ok(component.saved, 'the loaded settings become the baseline');
        assert.deepEqual(component.changes, []);
    });
});
