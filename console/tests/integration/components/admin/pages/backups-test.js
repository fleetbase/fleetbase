import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { tracked } from '@glimmer/tracking';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminPagesBackupsComponent from '@fleetbase/console/components/admin/pages/backups';

class Controller {
    @tracked tab;
    @tracked section;
    setTab = (tab) => (this.tab = tab);
}

module('Integration | Component | admin/pages/backups', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/pages/backups', AdminPagesBackupsComponent);
        this.controller = new Controller();
    });

    test('it loads the settings, runs and tasks and describes the schedule', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get database-backups/settings'] = {
            settings: { enabled: true, frequency: 'daily', disk: 's3', connections: ['mysql', 'sandbox'] },
            last_success: { completed_at: new Date().toISOString() },
        };
        stubs.routes['get database-backups/runs'] = { runs: [{ id: 1, status: 'completed' }] };
        stubs.routes['get schedule-monitor/tasks'] = [{ id: 1 }];
        await render(hbs`<Admin::Pages::Backups @controller={{this.controller}} />`);

        const component = this.captured.instance;
        assert.deepEqual(stubs.requests.find((request) => request.path === 'database-backups/runs').data, { limit: 25 });
        assert.strictEqual(component.description, 'Daily · s3 · mysql, sandbox');
        assert.deepEqual(component.runs, [{ id: 1, status: 'completed' }]);
        assert.deepEqual(component.tasks, [{ id: 1 }]);
        assert.ok(component.lastSuccess);
        assert.true(component.isRuns);
        assert.dom('[data-test-backup-run="1"]').exists();

        component.settings = { enabled: true, frequency: 'fortnightly' };
        assert.strictEqual(component.description, 'fortnightly', 'an unknown frequency is shown as it is');
        component.settings = { enabled: false, disk: 'local' };
        assert.strictEqual(component.description, 'Scheduled backups off · local');
        component.settings = { enabled: false };
        assert.strictEqual(component.description, 'Scheduled backups off');

        stubs.routes['post database-backups/run'] = {};
        await click('[data-test-backups-run-now]');
        assert.deepEqual(stubs.notifications.success, ['Backup queued. It runs in the background; Refresh shows its progress.']);
        stubs.routes['post database-backups/run'] = new Error('busy');
        await click('[data-test-backups-run-now]');
        assert.deepEqual(stubs.notifications.serverError, ['busy']);

        const before = stubs.requests.length;
        await click('[data-test-backups-refresh]');
        assert.strictEqual(stubs.requests.length, before + 3, 'Refresh loads all three again');
    });

    test('nothing answering leaves the page empty, and the settings tab follows the controller', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get database-backups/settings'] = new Error('x');
        stubs.routes['get database-backups/runs'] = new Error('x');
        stubs.routes['get schedule-monitor/tasks'] = new Error('x');
        await render(hbs`<Admin::Pages::Backups @controller={{this.controller}} />`);

        const component = this.captured.instance;
        assert.strictEqual(component.settings, null);
        assert.strictEqual(component.lastSuccess, null);
        assert.deepEqual(component.runs, []);
        assert.deepEqual(component.tasks, []);
        assert.true(component.loaded);
        assert.strictEqual(component.description, 'Database backups, their schedule and storage, and restore');

        component.showSettings();
        await settled();
        assert.strictEqual(component.currentTab, 'settings');
        assert.false(component.isRuns);
        assert.dom('[data-test-backups-run-now]').doesNotExist();

        this.controller.tab = 'bogus';
        assert.strictEqual(component.currentTab, 'runs', 'an unknown tab falls back to Runs');
        this.controller.tab = undefined;
        this.controller.section = 'Schedule and storage';
        assert.strictEqual(component.currentTab, 'settings', 'a search hit on a section opens its tab');
        this.controller.section = 'Other';
        assert.strictEqual(component.currentTab, 'runs');
    });

    test('while loading nothing is known yet', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        let finish;
        const pending = new Promise((resolve) => (finish = resolve));
        stubs.routes['get database-backups/settings'] = () => pending;
        await render(hbs`<Admin::Pages::Backups @controller={{this.controller}} />`);

        const component = this.captured.instance;
        assert.false(component.loaded);
        assert.strictEqual(component.lastSuccess, null);
        assert.deepEqual(component.tasks, []);
        finish(null);
        await settled();
        await component.load.last;
        assert.true(component.loaded);
    });

    test('without a controller it opens on Runs', async function (assert) {
        stubAdminServices(this.owner, {});
        await render(hbs`<Admin::Pages::Backups />`);
        const component = this.captured.instance;
        assert.strictEqual(component.currentTab, 'runs');
        component.showSettings();
        assert.strictEqual(component.currentTab, 'runs');
    });
});
