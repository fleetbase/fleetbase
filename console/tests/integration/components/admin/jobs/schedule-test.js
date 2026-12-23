import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminJobsScheduleComponent from '@fleetbase/console/components/admin/jobs/schedule';

const ago = (minutes) => new Date(Date.now() - minutes * 60 * 1000).toISOString();

module('Integration | Component | admin/jobs/schedule', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/jobs/schedule', AdminJobsScheduleComponent);
        this.opened = [];
        this.onOpenLogs = (task) => this.opened.push(task);
    });

    test('it sorts tasks by state, describes each and runs one now', async function (assert) {
        const stubs = stubAdminServices(this.owner, { schedule_run: true });
        this.tasks = [
            { id: 1, name: 'ok-task', cron_expression: '* * * * *', timezone: 'UTC', last_started_at: ago(0.5), last_finished_at: ago(0.25), next_run_at: '2026-12-02T03:28:00Z' },
            { id: 2, name: 'failed-task', cron_expression: '0 * * * *', last_started_at: ago(1), last_failed_at: '2026-12-02T03:28:00Z' },
            { id: 3, name: 'never-task', cron_expression: '0 3 * * *' },
            { id: 5, name: 'never-again', cron_expression: '0 3 * * *' },
            { id: 4, name: 'running-task', cron_expression: '* * * * *', last_started_at: ago(1) },
        ];
        await render(hbs`<Admin::Jobs::Schedule @tasks={{this.tasks}} @onOpenLogs={{this.onOpenLogs}} />`);

        const component = this.captured.instance;
        assert.deepEqual(
            component.rows.map((row) => [row.name, row.state.id, row.runs]),
            [
                ['failed-task', 'failed', 'hourly'],
                ['running-task', 'running', 'every minute'],
                ['never-task', 'never', 'daily'],
                ['never-again', 'never', 'daily'],
                ['ok-task', 'ok', 'every minute'],
            ]
        );
        const [failed, running, , , ok] = component.rows;
        assert.strictEqual(failed.stateTitle, 'Last failed 2 Dec 03:28');
        assert.strictEqual(ok.stateTitle, 'Next run 2 Dec 03:28');
        assert.strictEqual(running.stateTitle, null);
        assert.strictEqual(ok.expression, '* * * * * · UTC');
        assert.strictEqual(component.heartbeat, null, 'a scheduler that ran a minute ago is fine');
        assert.strictEqual(component.runNote, 'Run this task now, outside its schedule');

        await click('[data-test-jobs-run-now="4"]');
        assert.deepEqual(stubs.requests.at(-1), { method: 'post', path: 'schedule-monitor/4/run', data: {}, options: undefined });
        assert.deepEqual(component.started, { 4: true });
        assert.deepEqual(stubs.notifications.success, ['Started running-task. Its run shows in the logs when it finishes.']);
        assert.deepEqual(this.opened, [], 'Run now does not open the row');

        await click('[data-test-jobs-task="3"] button');
        assert.strictEqual(this.opened.at(-1).id, 3, 'the name opens the logs');
        await click('[data-test-jobs-task="1"] td:nth-child(2)');
        assert.strictEqual(this.opened.at(-1).id, 1, 'so does the row');
    });

    test('a failed run is reported, and Run now waits on the capability', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['post schedule-monitor/1/run'] = new Error('refused');
        this.tasks = [{ id: 1, name: 'task', cron_expression: '* * * * *' }];
        await render(hbs`<Admin::Jobs::Schedule @tasks={{this.tasks}} @onOpenLogs={{this.onOpenLogs}} />`);

        const component = this.captured.instance;
        assert.dom('[data-test-jobs-run-now="1"]').isDisabled();
        assert.strictEqual(component.runNote, 'Needs running a scheduled task now on the server (core-api PR #360).');

        await click('[data-test-jobs-task="1"] td.is-end > span');
        assert.deepEqual(this.opened, [], 'a click beside the disabled Run now does not open the row');

        await component.run.perform(component.rows[0]);
        assert.deepEqual(stubs.notifications.serverError, ['refused']);
        assert.deepEqual(component.started, {});

        component.open(component.rows[0]);
        assert.ok(true, 'opening without @onOpenLogs does nothing');
    });

    test('the heartbeat warns, then turns critical, and an empty list says so', async function (assert) {
        stubAdminServices(this.owner, {});
        this.tasks = [{ id: 1, name: 'task', cron_expression: '0 3 * * *', last_started_at: ago(30), last_finished_at: ago(29) }];
        await render(hbs`<Admin::Jobs::Schedule @tasks={{this.tasks}} />`);

        assert.strictEqual(this.captured.instance.heartbeat.tone, 'warn');
        assert.dom('[data-test-jobs-heartbeat]').exists();

        this.set('tasks', [{ id: 1, name: 'task', cron_expression: '0 3 * * *', last_started_at: '2026-12-02T03:28:00Z' }]);
        assert.deepEqual(this.captured.instance.heartbeat, { tone: 'crit', since: '2 Dec 03:28' });

        this.set('tasks', undefined);
        assert.strictEqual(this.captured.instance.heartbeat, null, 'no tasks, no heartbeat');
        assert.deepEqual(this.captured.instance.rows, []);
        assert.dom(this.element).containsText('No scheduled tasks are monitored');
    });
});
