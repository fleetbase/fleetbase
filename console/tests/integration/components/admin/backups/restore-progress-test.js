import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminBackupsRestoreProgressComponent from '@fleetbase/console/components/admin/backups/restore-progress';

const T0 = '2026-12-02T03:00:00Z';
const at = (seconds) => new Date(Date.parse(T0) + seconds * 1000).toISOString();

module('Integration | Component | admin/backups/restore-progress', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/backups/restore-progress', AdminBackupsRestoreProgressComponent);
        this.transitions = [];
        const context = this;
        this.patchRouter = () =>
            Object.defineProperty(this.captured.instance, 'router', {
                configurable: true,
                value: { transitionTo: (...args) => context.transitions.push(args) },
            });
    });

    test('without a restore it waits in the queue', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        await render(hbs`<Admin::Backups::RestoreProgress />`);

        const component = this.captured.instance;
        assert.dom('[data-test-restore-progress="queued"]').containsText('Queued: the steps start in a moment.');
        assert.deepEqual(component.steps, []);
        assert.strictEqual(component.took, null);
        assert.strictEqual(component.failedStep, null);
        assert.strictEqual(component.safetyRun, null, 'no @safetyRun, no fresh backup to offer');
        assert.strictEqual(component.safetyLabel, 'Restore the fresh backup');
        assert.strictEqual(stubs.requests.length, 0);
        component.restoreSafety();
        assert.ok(true, 'restoring the fresh backup without @onRestoreRun does nothing');
    });

    test('it polls a running restore until it completes, through errors', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        const seen = [];
        let calls = 0;
        stubs.routes['get database-backups/restores/r1'] = () => {
            calls++;
            seen.push(this.captured.instance.pollError);
            if (calls === 1) {
                return new Error('Service unavailable');
            }
            if (calls === 2) {
                throw {};
            }
            if (calls === 3) {
                return {};
            }
            return { restore: { id: 'r1', status: 'completed', created_at: T0, steps: [{ key: 'verify', started_at: at(0), finished_at: at(95) }] } };
        };
        this.restore = { id: 'r1', status: 'running', steps: [] };
        await render(hbs`<Admin::Backups::RestoreProgress @restore={{this.restore}} />`);
        this.patchRouter();

        assert.deepEqual(seen, [null, 'Service unavailable', 'The restore did not answer; still trying.', null], 'an error is shown until the next answer');
        const component = this.captured.instance;
        assert.true(component.isDone);
        assert.strictEqual(component.took, '1m 35s');
        assert.dom('[data-test-restore-done]').containsText('Restore finished in 1m 35s');

        await click('[data-test-restore-done] button');
        assert.deepEqual(this.transitions, [['console.admin.virtual', 'maintenance', { queryParams: { view: 'audit-log' } }]]);
    });

    test('it labels each step by its status', async function (assert) {
        stubAdminServices(this.owner, {});
        this.restore = {
            status: 'running',
            created_at: T0,
            steps: [
                { key: 'verify', status: 'done', started_at: at(0), finished_at: at(30) },
                { key: 'safety_backup', status: 'done', started_at: at(30), finished_at: at(30.5) },
                { key: 'maintenance_on', status: 'done' },
                { key: 'restore', status: 'running', message: '42%' },
                { key: 'migrate', status: 'running', message: 'Applying' },
                { key: 'pause_jobs', status: 'running' },
                { key: 'resume_jobs', status: 'skipped', title: 'Resume later' },
                { key: 'custom' },
            ],
        };
        await render(hbs`<Admin::Backups::RestoreProgress @restore={{this.restore}} />`);

        const component = this.captured.instance;
        assert.deepEqual(
            component.steps.map((step) => [step.title, step.pill.label, step.pill.tone, step.pill.dot]),
            [
                ['Download and check the file', 'Done · 30 s', 'ok', true],
                ['Fresh backup of today', 'Done', 'ok', true],
                ['Maintenance mode on', 'Done', 'ok', true],
                ['Restore the database', '42%', 'info', true],
                ['Migrations and cache clear', 'Running', 'info', true],
                ['Scheduler and queues paused', 'Running', 'info', true],
                ['Resume later', 'Skipped', 'neutral', true],
                ['custom', 'Waiting', 'neutral', false],
            ]
        );
        assert.strictEqual(component.took, '30.5 s', 'from the first start to the last finish');
        assert.dom('[data-test-restore-step]').exists({ count: 8 });
        assert.dom(this.element).containsText('If any step fails');

        component.restore = { status: 'running', created_at: T0, steps: [{ key: 'verify', finished_at: at(5) }] };
        assert.strictEqual(component.took, '5 s', 'a first step without a start counts from the restore');
        component.pollError = 'Still trying.';
        await settled();
        assert.dom(this.element).containsText('Still trying.');
    });

    test('a failed restore offers the fresh backup and ending maintenance', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        this.restore = { id: 'r2', status: 'failed', error: 'disk full', safety_run: 5, steps: [{ key: 'restore', status: 'failed' }] };
        this.restoredRuns = [];
        this.safetyRun = (restore) => (restore.safety_run ? { id: restore.safety_run, started_at: T0 } : null);
        this.onRestoreRun = (run) => this.restoredRuns.push(run);
        await render(hbs`<Admin::Backups::RestoreProgress @restore={{this.restore}} @safetyRun={{this.safetyRun}} @onRestoreRun={{this.onRestoreRun}} />`);

        const component = this.captured.instance;
        assert.strictEqual(stubs.requests.length, 0, 'a finished restore is not polled');
        assert.true(component.isFailed);
        assert.strictEqual(component.failedStep.title, 'Restore the database');
        assert.dom('[data-test-restore-failed]').containsText('The restore failed at “Restore the database”: disk full.');
        assert.strictEqual(component.safetyLabel, 'Restore the fresh backup (2 Dec 03:00)');

        await click('[data-test-restore-safety]');
        assert.deepEqual(this.restoredRuns, [{ id: 5, started_at: T0 }]);

        await click('[data-test-restore-maintenance-off]');
        assert.true(component.endingMaintenance);

        assert.deepEqual(await component.submitEndMaintenance('tok'), { ended: true });
        assert.deepEqual(stubs.requests.at(-1), {
            method: 'post',
            path: 'database-backups/restores/r2/maintenance-off',
            data: {},
            options: { headers: { 'X-Admin-Confirm': 'tok' }, rawError: true },
        });

        component.closeEndMaintenance();
        assert.false(component.endingMaintenance);
        assert.false(component.maintenanceEnded, 'closing without ending keeps maintenance on');

        component.closeEndMaintenance({ ended: true });
        await settled();
        assert.true(component.maintenanceEnded);
        assert.dom('[data-test-restore-failed]').containsText('Maintenance mode is off.');
        assert.dom('[data-test-restore-maintenance-off]').doesNotExist();

        component.restore = { status: 'failed', steps: [] };
        await settled();
        assert.strictEqual(component.safetyRun, null);
        assert.dom('[data-test-restore-failed]').containsText('The restore failed.');
        assert.dom('[data-test-restore-safety]').doesNotExist();
        assert.strictEqual(component.safetyLabel, 'Restore the fresh backup');
    });
});
