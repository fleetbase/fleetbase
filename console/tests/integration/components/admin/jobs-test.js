import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, settled, click } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminJobsComponent from '@fleetbase/console/components/admin/jobs';

const MINUTE = 60 * 1000;

function startedAgo(ms) {
    return { id: `task-${ms}`, name: 'telemetry:sync', cron_expression: '* * * * *', last_started_at: new Date(Date.now() - ms).toISOString() };
}

/**
 * Lets the task's fetch (a native promise, which settled() does not track) resolve.
 */
function flush() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

module('Integration | Component | admin/jobs', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.metric = { value: 1234 };
        this.failMetric = false;

        class FetchStub extends Service {
            get(path) {
                context.requests.push(path);
                if (path === 'metrics/admin/kpis/failed-jobs') {
                    return context.failMetric ? Promise.reject(new Error('no metrics')) : Promise.resolve(context.metric);
                }
                return Promise.resolve({});
            }
        }

        this.owner.register('service:fetch', FetchStub);
        this.badge = () => this.owner.lookup('service:admin-navigation').badges['jobs-and-schedule'];
        this.tabs = [];
        this.onTab = (tab) => this.tabs.push(tab);

        const captured = captureComponent(this.owner, 'admin/jobs', AdminJobsComponent);
        this.build = async () => {
            await render(hbs`<Admin::Jobs @tasks={{this.tasks}} @tab={{this.tab}} @onTab={{this.onTab}} />`);
            await flush();
            await settled();
            return captured.instance;
        };
    });

    test('it counts the failed jobs and the tasks on their tabs, and opens on Scheduled tasks', async function (assert) {
        this.tasks = [startedAgo(MINUTE), startedAgo(2 * MINUTE)];
        const component = await this.build();

        assert.ok(this.requests.includes('metrics/admin/kpis/failed-jobs'));
        assert.strictEqual(component.failedCount, 1234);
        assert.deepEqual(component.tabs, [
            { id: 'schedule', label: 'Scheduled tasks', count: 2 },
            { id: 'failed', label: 'Failed jobs', count: (1234).toLocaleString() },
            { id: 'queues', label: 'Queues' },
        ]);
        assert.strictEqual(component.currentTab, 'schedule');
        assert.dom('[data-test-admin-tab="schedule"]').hasClass('is-active');
        assert.dom('[data-test-admin-tab="failed"]').containsText((1234).toLocaleString());
        assert.strictEqual(this.badge(), null, 'a scheduler that ran a minute ago has no badge');

        await click('[data-test-admin-tab="queues"]');
        assert.deepEqual(this.tabs, ['queues'], 'a tab is handed to @onTab');
    });

    test('@tab picks Failed jobs or Queues; anything else is Scheduled tasks', async function (assert) {
        this.tab = 'failed';
        const component = await this.build();
        assert.strictEqual(component.currentTab, 'failed');
        assert.dom('[data-test-admin-tab="failed"]').hasClass('is-active');

        this.set('tab', 'queues');
        assert.strictEqual(component.currentTab, 'queues');
        assert.dom('[data-test-admin-tab="queues"]').hasClass('is-active');

        this.set('tab', 'elsewhere');
        assert.strictEqual(component.currentTab, 'schedule');
    });

    test('no tasks and no failures leave the tabs uncounted', async function (assert) {
        this.metric = {};
        const component = await this.build();

        assert.strictEqual(component.failedCount, 0, 'a metric without a value is none');
        assert.strictEqual(component.tabs[0].count, null);
        assert.strictEqual(component.tabs[1].count, null);
        assert.strictEqual(this.badge(), null, 'no tasks, no heartbeat to warn about');
    });

    test('a metric that cannot be read leaves the count unknown', async function (assert) {
        this.failMetric = true;
        const component = await this.build();

        assert.strictEqual(component.failedCount, null);
        assert.strictEqual(component.tabs[1].count, null);
    });

    test('a scheduler that has stopped badges the page in the rail', async function (assert) {
        this.tasks = [startedAgo(20 * MINUTE)];
        const component = await this.build();
        assert.deepEqual(this.badge(), { count: '!', tone: 'crit', title: 'The scheduler is not running' }, 'stale after ten minutes');

        component.args.tasks.splice(0, 1, startedAgo(2 * 60 * MINUTE));
        component.updateBadge();
        assert.deepEqual(this.badge(), { count: '!', tone: 'crit', title: 'The scheduler is not running' }, 'and still after an hour');

        component.args.tasks.splice(0, 1, startedAgo(MINUTE));
        component.updateBadge();
        assert.strictEqual(this.badge(), null, 'a fresh start clears it');
    });
});
