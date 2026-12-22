import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminQueueSettingsComponent from '@fleetbase/console/components/admin/queue-settings';

/** Lets the component's native promise chains (which settled() does not track) resolve. */
async function flush(times = 3) {
    for (let i = 0; i < times; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
}

module('Integration | Component | admin/queue-settings', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.capabilities = {};
        this.health = { checks: [{ key: 'queue', status: 'ok', summary: '2 workers', detail: 'horizon running' }] };
        this.config = { driver: 'redis', connections: ['sync', 'redis', 'beanstalkd', 'sqs', 'rabbitmq'] };
        this.postResponse = () => Promise.resolve({ status: 'ok', message: 'Pushed.' });

        class FetchStub extends Service {
            get(path) {
                context.requests.push({ method: 'get', path });
                if (path === 'admin/capabilities') return Promise.resolve({ capabilities: context.capabilities });
                if (path === 'admin/health') return Promise.resolve(context.health);
                return Promise.resolve(context.config);
            }
            post(path, payload) {
                context.requests.push({ method: 'post', path, payload });
                return context.postResponse(path);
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

        this.captured = captureComponent(this.owner, 'admin/queue-settings', AdminQueueSettingsComponent);
        this.set('show', true);
        this.build = async () => {
            await render(hbs`{{#if this.show}}<Admin::QueueSettings />{{/if}}`);
            await flush();
            return this.captured.instance;
        };
    });

    test('the driver and its connection are rows, and the worker comes from the live checks', async function (assert) {
        this.capabilities = { health: true };
        const component = await this.build();

        assert.false(component.isFirstLoad);
        assert.deepEqual(
            component.driverOptions.map((option) => option.label),
            ['Sync (no worker)', 'Redis', 'Beanstalkd', 'Amazon SQS', 'rabbitmq'],
            "the server's connections, an unknown one by its key"
        );
        assert.dom('[data-test-queue-driver]').hasValue('redis');
        assert.strictEqual(component.driverName, 'Redis');
        assert.strictEqual(component.driverSub, 'Where jobs wait for a worker');
        assert.deepEqual(component.fields, [], 'redis has no fields of its own');
        assert.deepEqual(component.worker, { status: 'ok', label: 'Running', tone: 'ok', summary: '2 workers', detail: 'horizon running' });
        assert.dom('[data-test-queue-worker]').containsText('Running').containsText('horizon running');

        component.selectDriver({ target: { value: 'sqs' } });
        await settled();
        assert.deepEqual(
            component.fields.map((field) => field.key),
            ['sqsPrefix', 'sqsQueue', 'sqsSuffix']
        );
        assert.dom('#queue-sqsQueue').exists();

        component.setDriver('sync');
        assert.strictEqual(component.driverSub, 'Jobs run inside the request that starts them');
        component.setDriver('custom');
        assert.strictEqual(component.driverName, 'custom', 'an unknown driver reads as its key');
    });

    test('without connections every driver is offered; without live checks the worker is pending', async function (assert) {
        this.config = { driver: 'sync' };
        const component = await this.build();

        assert.deepEqual(
            component.driverOptions.map((option) => option.key),
            ['sync', 'database', 'redis', 'beanstalkd', 'sqs', 'null']
        );
        assert.strictEqual(component.worker, null);
        assert.false(component.hasLiveChecks);
        assert.strictEqual(component.pendingNote, 'Needs live health checks on the server (core-api PR #360).');
        assert.dom('[data-test-queue-worker]').containsText('Live checks pending');
    });

    test('a server with live checks that did not report the queue shows it as unknown', async function (assert) {
        this.capabilities = { health: true };
        this.health = { checks: [] };
        const component = await this.build();

        assert.strictEqual(component.worker, null);
        assert.dom('[data-test-queue-worker]').containsText('Unknown').containsText('Not reported');
    });

    test('edits are named in the save bar, saved, or discarded', async function (assert) {
        const component = await this.build();
        assert.deepEqual(component.changes, []);

        component.setDriver('beanstalkd');
        component.set('beanstalkdHost', { target: { value: 'queue.internal' } });
        component.set('beanstalkdQueue', 'jobs');
        assert.deepEqual(component.changes, ['Driver', 'Host', 'Queue']);

        component.discard();
        assert.deepEqual(component.changes, []);
        assert.strictEqual(component.driver, 'redis');

        component.setDriver('sqs');
        component.set('sqsQueue', 'jobs');
        await component.saveAll.perform();
        assert.deepEqual(this.requests.at(-1), {
            method: 'post',
            path: 'settings/queue-config',
            payload: { driver: 'sqs', sqs: { prefix: null, queue: 'jobs', suffix: null }, beanstalkd: { host: 'localhost', queue: 'default' } },
        });
        assert.deepEqual(component.changes, [], 'saving moves the baseline');
        assert.deepEqual(this.notifications().successes, ['Queue configuration saved.']);

        this.postResponse = () => Promise.reject(new Error('save failed'));
        await component.saveAll.perform();
        assert.deepEqual(this.notifications().errors, ['save failed']);
    });

    test('the test result shows only while its driver is still the one chosen', async function (assert) {
        const component = await this.build();
        assert.strictEqual(component.testResult, null);

        await component.runTest.perform();
        assert.deepEqual(this.requests.at(-1).payload, { queue: 'redis' });
        assert.deepEqual(component.testResult, { passed: true, label: 'Passed', tone: 'ok', message: 'Pushed.' });
        await settled();
        assert.dom('[data-test-queue-test]').containsText('Passed').containsText('Pushed.');

        component.setDriver('sync');
        assert.strictEqual(component.testResult, null, 'another driver hides the old result');

        this.postResponse = () => Promise.reject(new Error('connection refused'));
        await component.runTest.perform();
        assert.deepEqual(component.testResult, { passed: false, label: 'Failed', tone: 'crit', message: 'connection refused' });

        this.postResponse = () => Promise.reject(null);
        await component.runTest.perform();
        assert.strictEqual(component.testResult.message, 'The test could not run.');
    });

    test('a health answer that arrives after teardown is dropped', async function (assert) {
        this.capabilities = { health: true };
        let answer;
        const health = this.health;
        this.health = new Promise((resolve) => (answer = () => resolve(health)));
        await render(hbs`{{#if this.show}}<Admin::QueueSettings />{{/if}}`);
        const component = this.captured.instance;
        this.set('show', false);
        await settled();
        answer();
        await flush();

        assert.true(component.isDestroyed);
        assert.strictEqual(component.health, null, 'the late answer is not applied');
    });

    test('while the settings load there is nothing to save', async function (assert) {
        let answer;
        const config = this.config;
        this.config = new Promise((resolve) => (answer = () => resolve(config)));
        const component = await this.build();

        assert.true(component.isFirstLoad);
        assert.strictEqual(component.saved, null);
        assert.deepEqual(component.changes, []);

        answer();
        await flush();
        assert.false(component.isFirstLoad);
        assert.ok(component.saved, 'the loaded settings become the baseline');
    });
});
