import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';

module('Unit | Controller | console/admin/schedule-monitor', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        const self = this;
        this.calls = [];
        // The router is built at boot, before a test can register its own.
        const router = this.owner.lookup('service:router');
        Object.defineProperty(router, 'transitionTo', {
            configurable: true,
            value: (...args) => {
                self.calls.push(['transitionTo', ...args]);
                return 'transition';
            },
        });
        Object.defineProperty(router, 'refresh', {
            configurable: true,
            value: (...args) => {
                self.calls.push(['refresh', ...args]);
                return 'refreshed';
            },
        });
        this.controller = this.owner.lookup('controller:console/admin/schedule-monitor');
    });

    test('the tab is kept in the query, Schedule being the page without one', function (assert) {
        assert.deepEqual(this.controller.queryParams, ['tab']);
        assert.strictEqual(this.controller.tab, null);

        this.controller.setTab('failed');
        assert.strictEqual(this.controller.tab, 'failed');
        this.controller.setTab('schedule');
        assert.strictEqual(this.controller.tab, null);
    });

    test('a task’s logs open over the list, and refresh reloads the page', function (assert) {
        const task = { id: 'task_1' };
        assert.strictEqual(this.controller.openLogs(task), 'transition');
        assert.strictEqual(this.controller.refresh(), 'refreshed');
        assert.deepEqual(this.calls, [
            ['transitionTo', 'console.admin.schedule-monitor.logs', task],
            ['refresh', 'console.admin.schedule-monitor'],
        ]);
    });
});
