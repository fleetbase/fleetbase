import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminJobsQueuesComponent, { BACKLOG_WARN } from '@fleetbase/console/components/admin/jobs/queues';

module('Integration | Component | admin/jobs/queues', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/jobs/queues', AdminJobsQueuesComponent);
    });

    test('without the jobs capability it shows the pending note and loads nothing', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        await render(hbs`<Admin::Jobs::Queues />`);

        assert.dom('[data-test-jobs-queues]').doesNotExist();
        assert.dom(this.element).containsText('Queue depth is not reported yet');
        assert.strictEqual(stubs.requests.filter((request) => request.path === 'admin/jobs/queues').length, 0);
        assert.false(this.captured.instance.failed, 'nothing loaded, nothing failed');
    });

    test('it lists each queue with its depth and the live worker', async function (assert) {
        const stubs = stubAdminServices(this.owner, { jobs: true });
        stubs.routes['get admin/jobs/queues'] = {
            queues: [{ name: 'default', connection: 'redis', size: BACKLOG_WARN }, { name: 'mail', size: 3 }, { name: 'events' }],
            worker: { alive: true, last_heartbeat_at: new Date(Date.now() - 2 * 60 * 1000).toISOString() },
        };
        await render(hbs`<Admin::Jobs::Queues />`);

        const component = this.captured.instance;
        assert.deepEqual(
            component.rows.map((row) => [row.name, row.connection, row.size, row.state.label, row.state.tone]),
            [
                ['default', 'redis', BACKLOG_WARN.toLocaleString(), 'Backlog', 'warn'],
                ['mail', '—', '3', 'Working', 'info'],
                ['events', '—', '0', 'Empty', 'ok'],
            ]
        );
        assert.dom('[data-test-jobs-queue]').exists({ count: 3 });
        assert.dom('[data-test-jobs-worker="ok"]').containsText('A queue worker is running: last heartbeat 2 min ago.');

        component.worker = { alive: true };
        assert.strictEqual(component.heartbeat.text, 'A queue worker is running.', 'no heartbeat time, no age');
    });

    test('a silent worker is critical, with or without a last heartbeat', async function (assert) {
        const stubs = stubAdminServices(this.owner, { jobs: true });
        stubs.routes['get admin/jobs/queues'] = { worker: { alive: false, last_heartbeat_at: '2026-12-02T03:28:00Z' } };
        await render(hbs`<Admin::Jobs::Queues />`);

        const component = this.captured.instance;
        assert.strictEqual(component.heartbeat.tone, 'crit');
        assert.strictEqual(component.heartbeat.text, 'No queue worker has reported since 2 Dec 03:28. Jobs wait until one runs (queue:work or Horizon).');
        assert.dom(this.element).containsText('No queues reported', 'an answer without queues is an empty list');

        component.worker = { alive: false };
        assert.strictEqual(component.heartbeat.text, 'No queue worker has reported. Jobs wait until one runs (queue:work or Horizon).');
        component.worker = null;
        assert.strictEqual(component.heartbeat, null);
    });

    test('a failed load says so, and an empty answer keeps no worker', async function (assert) {
        const stubs = stubAdminServices(this.owner, { jobs: true });
        stubs.routes['get admin/jobs/queues'] = new Error('down');
        await render(hbs`<Admin::Jobs::Queues />`);

        assert.dom(this.element).containsText('Queues could not be loaded');
        assert.true(this.captured.instance.loaded);

        stubs.routes['get admin/jobs/queues'] = null;
        await this.captured.instance.load.perform();
        assert.false(this.captured.instance.failed);
        assert.deepEqual(this.captured.instance.queues, []);
        assert.strictEqual(this.captured.instance.worker, null);
    });
});
