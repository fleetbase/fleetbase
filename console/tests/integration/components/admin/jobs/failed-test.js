import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, fillIn, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminJobsFailedComponent from '@fleetbase/console/components/admin/jobs/failed';

const JOBS = [
    { uuid: 'j1', name: 'Fleetbase\\FleetOps\\Jobs\\DispatchOrder', queue: 'default', failed_at: '2026-12-02T03:28:00Z', exception_summary: 'Timeout' },
    { id: 7, queue: 'mail' },
];

module('Integration | Component | admin/jobs/failed', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/jobs/failed', AdminJobsFailedComponent);
        this.counted = 0;
        this.onCount = () => this.counted++;
    });

    test('without the capability it counts the failures instead of listing them', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        this.count = 1200;
        await render(hbs`<Admin::Jobs::Failed @count={{this.count}} />`);

        assert.strictEqual(
            this.captured.instance.pendingDescription,
            `${(1200).toLocaleString()} jobs have failed. Each will be listed with its exception, to inspect, retry, delete or flush.`
        );
        assert.dom(this.element).containsText('Failed jobs are counted, not listed yet');
        assert.strictEqual(stubs.requests.length, 0);
        assert.false(this.captured.instance.failed, 'nothing loaded, nothing failed');
        assert.strictEqual(this.captured.instance.detail, null, 'and no job is open');

        this.set('count', 0);
        assert.strictEqual(this.captured.instance.pendingDescription, 'Each will be listed with its exception, to inspect, retry, delete or flush.');
    });

    test('it lists failed jobs, pages and searches', async function (assert) {
        const stubs = stubAdminServices(this.owner, { jobs: true });
        stubs.routes['get admin/jobs/failed'] = (query) =>
            query.page === 1 ? { failed_jobs: JOBS, meta: { current_page: 1, last_page: 2 } } : { failed_jobs: [{ id: 9 }], meta: { current_page: 2, last_page: 2 } };
        await render(hbs`<Admin::Jobs::Failed />`);

        const component = this.captured.instance;
        assert.deepEqual(stubs.requests[0].data, { page: 1, limit: 50 });
        assert.deepEqual(
            component.rows.map((row) => [row.id, row.name, row.className, row.queue, row.failedAt, row.exception]),
            [
                ['j1', 'DispatchOrder', 'Fleetbase\\FleetOps\\Jobs\\DispatchOrder', 'default', '2 Dec 03:28', 'Timeout'],
                [7, '—', '—', 'mail', '—', ''],
            ]
        );
        assert.dom('[data-test-jobs-failed-row]').exists({ count: 2 });
        assert.true(component.hasMore);

        await click('.console-admin-table-more button');
        assert.deepEqual(stubs.requests.at(-1).data, { page: 2, limit: 50 });
        assert.strictEqual(component.jobs.length, 3, 'the next page is appended');
        assert.false(component.hasMore);

        stubs.routes['get admin/jobs/failed'] = { failed_jobs: [] };
        await fillIn('input[type="search"]', 'Dispatch');
        assert.deepEqual(stubs.requests.at(-1).data, { page: 1, limit: 50, query: 'Dispatch' });
        assert.strictEqual(component.page, 1);
        assert.strictEqual(component.meta, null);
        assert.notOk(component.hasMore);
        assert.dom(this.element).containsText('No failed jobs match');
    });

    test('a failed load says so', async function (assert) {
        const stubs = stubAdminServices(this.owner, { jobs: true });
        stubs.routes['get admin/jobs/failed'] = new Error('down');
        await render(hbs`<Admin::Jobs::Failed />`);

        assert.true(this.captured.instance.failed);
        assert.dom(this.element).containsText('Failed jobs could not be loaded');

        stubs.routes['get admin/jobs/failed'] = null;
        await this.captured.instance.load.perform();
        await settled();
        assert.deepEqual(this.captured.instance.jobs, [], 'an empty answer is no jobs');
        assert.dom(this.element).containsText('No failed jobs');
    });

    test('it retries and deletes one, retries all, and reports failures', async function (assert) {
        const stubs = stubAdminServices(this.owner, { jobs: true });
        stubs.routes['get admin/jobs/failed'] = { failed_jobs: JOBS };
        await render(hbs`<Admin::Jobs::Failed @onCount={{this.onCount}} />`);

        const component = this.captured.instance;

        await click('[data-test-jobs-retry="j1"]');
        assert.deepEqual(stubs.requests.at(-1), { method: 'post', path: 'admin/jobs/failed/retry', data: { ids: ['j1'] }, options: undefined });
        assert.deepEqual(stubs.notifications.success, ['DispatchOrder is back on the default queue.']);
        assert.deepEqual(
            component.jobs.map((job) => job.id),
            [7]
        );
        assert.strictEqual(component.selected, null, 'the button does not open the row');
        assert.strictEqual(this.counted, 1);

        await click('[data-test-jobs-delete="7"]');
        assert.deepEqual(stubs.requests.at(-1).path, 'admin/jobs/failed/7');
        assert.strictEqual(stubs.requests.at(-1).method, 'delete');
        assert.deepEqual(component.jobs, []);
        assert.strictEqual(this.counted, 2);

        assert.dom('[data-test-jobs-retry-all]').isDisabled('Retry all waits for a job');

        component.jobs = JOBS;
        await settled();
        await click('[data-test-jobs-retry-all]');
        assert.deepEqual(stubs.requests.filter((request) => request.path === 'admin/jobs/failed/retry').at(-1).data, { all: true });
        assert.strictEqual(stubs.notifications.success.at(-1), 'Every failed job is back on its queue.');
        assert.strictEqual(component.jobs.length, 2, 'the list is reloaded');
        assert.strictEqual(this.counted, 3);

        stubs.routes['post admin/jobs/failed/retry'] = new Error('retry failed');
        stubs.routes['delete admin/jobs/failed/j1'] = new Error('delete failed');
        await component.retry.perform(component.rows[0]);
        await component.retryAll.perform();
        await component.remove.perform(component.rows[0]);
        assert.deepEqual(stubs.notifications.serverError, ['retry failed', 'retry failed', 'delete failed']);
        assert.strictEqual(component.jobs.length, 2, 'nothing is removed on failure');
    });

    test('without @onCount, the actions still work', async function (assert) {
        const stubs = stubAdminServices(this.owner, { jobs: true });
        stubs.routes['get admin/jobs/failed'] = { failed_jobs: JOBS };
        await render(hbs`<Admin::Jobs::Failed />`);

        const component = this.captured.instance;

        await component.retry.perform(component.rows[0]);
        await component.remove.perform(component.rows[0]);
        await component.retryAll.perform();
        component.closeFlush({ flushed: true });
        assert.deepEqual(component.jobs, []);
        assert.strictEqual(stubs.notifications.serverError.length, 0);
    });

    test('a row opens its exception and payload, and deleting it closes the sheet', async function (assert) {
        const stubs = stubAdminServices(this.owner, { jobs: true });
        stubs.routes['get admin/jobs/failed'] = { failed_jobs: JOBS };
        stubs.routes['get admin/jobs/failed/j1'] = { failed_job: { exception: 'Full trace', connection: 'redis', payload: { job: 'x' } } };
        await render(hbs`<Admin::Jobs::Failed />`);

        const component = this.captured.instance;

        await click('[data-test-jobs-failed-row="j1"] td:nth-child(2)');
        assert.dom('[data-test-jobs-failed-sheet]').exists();
        assert.dom('[data-test-jobs-failed-exception]').hasText('Full trace');
        assert.strictEqual(component.payload, JSON.stringify({ job: 'x' }, null, 2));
        assert.dom('[data-test-jobs-failed-row="j1"]').hasClass('is-selected');

        component.detail = { payload: 'raw payload' };
        assert.strictEqual(component.payload, 'raw payload', 'a string payload is shown as it is');

        await component.remove.perform(component.rows[1]);
        assert.strictEqual(component.selected.id, 'j1', 'deleting another job keeps the sheet');
        await component.remove.perform(component.rows[0]);
        assert.strictEqual(component.selected, null);
        assert.strictEqual(component.payload, null);

        stubs.routes['get admin/jobs/failed/j1'] = new Error('gone');
        component.jobs = JOBS;
        await component.open.perform(component.rows[0]);
        assert.deepEqual(stubs.notifications.serverError, ['gone']);
        assert.strictEqual(component.detail, null);

        stubs.routes['get admin/jobs/failed/j1'] = null;
        await component.open.perform(component.rows[0]);
        assert.strictEqual(component.detail, null, 'an empty answer has no detail');
        component.close();
        await settled();
        assert.dom('[data-test-jobs-failed-sheet]').doesNotExist();
    });

    test('flush is confirmed, sent with the confirm token and empties the list', async function (assert) {
        const stubs = stubAdminServices(this.owner, { jobs: true });
        stubs.routes['get admin/jobs/failed'] = { failed_jobs: JOBS, meta: { current_page: 1, last_page: 1 } };
        await render(hbs`<Admin::Jobs::Failed @count={{2}} @onCount={{this.onCount}} />`);

        const component = this.captured.instance;

        await click('[data-test-jobs-flush]');
        assert.true(component.flushing);

        assert.deepEqual(await component.flush('tok'), { flushed: true });
        assert.deepEqual(stubs.requests.at(-1), { method: 'post', path: 'admin/jobs/failed/flush', data: {}, options: { headers: { 'X-Admin-Confirm': 'tok' }, rawError: true } });

        component.closeFlush();
        assert.false(component.flushing);
        assert.strictEqual(component.jobs.length, 2, 'closing without a flush keeps the list');

        component.closeFlush({ flushed: true });
        assert.deepEqual(component.jobs, []);
        assert.strictEqual(component.meta, null);
        assert.strictEqual(this.counted, 1);
    });
});
