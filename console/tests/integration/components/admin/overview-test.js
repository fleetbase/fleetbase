import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminOverviewComponent, { formatMetric } from '@fleetbase/console/components/admin/overview';

/** Lets the component's native promise chains (which settled() does not track) resolve. */
async function flush(times = 4) {
    for (let i = 0; i < times; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-12-02T12:00:00Z');
const ago = (ms) => new Date(NOW - ms).toISOString();

function kpi(value, recent) {
    return { value, sparkline: recent === undefined ? undefined : { data: [0, recent] } };
}

module('Integration | Component | admin/overview', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.capabilities = {};
        this.fail = {};
        this.responses = {
            'admin/health': { checked_at: new Date(Date.now() - 5 * MINUTE).toISOString(), checks: [] },
            'schedule-monitor/tasks': [{ name: 'backup:run', last_started_at: new Date(Date.now() - MINUTE).toISOString() }],
            'database-backups/settings': { settings: { enabled: true, frequency: 'daily' }, last_success: null },
            'database-backups/runs': { runs: [{ status: 'completed', connection: 'mysql', completed_at: new Date(Date.now() - HOUR).toISOString(), size_bytes: 1536 }] },
            'updates/status': { current: 'v0.10.0', latest: 'v0.10.0', update_available: false },
            'metrics/admin/widgets/system-diagnostics': {
                items: [
                    { title: 'Queue', value: 'OK', description: 'redis' },
                    { title: 'Mail', value: 'OK', description: 'ses' },
                    { title: 'Filesystem', value: 'OK', description: 's3' },
                    { title: 'Socket', value: 'Missing', description: 'socketcluster' },
                ],
            },
            'metrics/admin/widgets/organization-risk-queue': { items: [] },
            'metrics/admin/widgets/configuration-gaps': { items: [] },
            'metrics/admin/kpis/organizations-total': kpi(12, 3),
            'metrics/admin/kpis/users-total': kpi(40),
            'metrics/admin/kpis/failed-jobs': kpi(0, 0),
        };

        class FetchStub extends Service {
            get(path, query) {
                context.requests.push({ method: 'get', path, query });
                if (path === 'admin/capabilities') return Promise.resolve({ capabilities: context.capabilities });
                if (context.fail[path]) return Promise.reject(new Error(`${path} failed`));
                return Promise.resolve(context.responses[path] ?? null);
            }
            post(path, payload) {
                context.requests.push({ method: 'post', path, payload });
                return context.fail.post ? Promise.reject(new Error('post failed')) : Promise.resolve({});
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
        class AdminNavigationStub extends Service {
            badges = {};
            setBadge(page, badge) {
                this.badges = { ...this.badges, [page]: badge };
            }
        }
        this.owner.register('service:fetch', FetchStub);
        this.owner.register('service:notifications', NotificationsStub);
        this.owner.register('service:admin-navigation', AdminNavigationStub);
        this.notifications = () => this.owner.lookup('service:notifications');
        this.badges = () => this.owner.lookup('service:admin-navigation').badges;

        const captured = captureComponent(this.owner, 'admin/overview', AdminOverviewComponent);
        this.build = async () => {
            await render(hbs`<Admin::Overview />`);
            await flush();
            const component = captured.instance;
            this.transitions = [];
            Object.defineProperty(component, 'router', {
                configurable: true,
                value: { transitionTo: (...args) => this.transitions.push(args) },
            });
            return component;
        };
        /** Pins the clock the getters read, so ages are exact. */
        this.at = (component) => {
            component.now = NOW;
            return component;
        };
    });

    test('without live checks it checks what it can already know', async function (assert) {
        const component = await this.build();

        assert.false(component.isLive);
        assert.false(component.isLoading);
        assert.deepEqual(
            component.checks.map(({ key, status, label }) => [key, status, label]),
            [
                ['scheduler', 'ok', 'OK'],
                ['failed_jobs', 'ok', 'None'],
                ['queue', 'unknown', 'Unknown'],
                ['backups', 'ok', 'OK'],
                ['mail', 'unknown', 'Configured'],
                ['storage', 'unknown', 'Configured'],
                ['realtime', 'critical', 'Missing'],
                ['updates', 'ok', 'Current'],
            ]
        );
        assert.strictEqual(component.checks.find((check) => check.key === 'mail').detail, 'Amazon SES · configured');
        assert.dom('[data-test-overview-check="realtime"]').containsText('not configured');
        assert.dom('[data-test-overview-pending]').exists();
        assert.dom('[data-test-overview-attention-item="realtime"]').containsText('Realtime: not configured');
        assert.deepEqual(this.badges().overview, { count: 1, tone: 'crit', title: '1 checks need attention' });
        assert.strictEqual(this.badges()['jobs-and-schedule'], null);
        assert.strictEqual(component.checkedLabel, 'checked just now');
        assert.deepEqual(
            this.requests.filter((request) => request.path === 'admin/health'),
            [],
            'health is not asked for without the capability'
        );
        assert.deepEqual(this.requests.find((request) => request.path === 'database-backups/runs').query, { limit: 10 });
    });

    test('the figures strip', async function (assert) {
        const component = await this.build();

        assert.deepEqual(component.figures, [
            { key: 'organizations-total', label: 'Organizations', value: '12', foot: '+3 in 30 days' },
            { key: 'users-total', label: 'Users', value: '40', foot: '' },
            { key: 'active-admins', label: 'Active admins', value: '—', foot: 'system admins' },
            { key: 'suspicious-activity', label: 'Suspicious activity', value: '—', foot: '30 days' },
        ]);
        component.kpis = { 'users-total': { sparkline: { data: [1, 2] } } };
        assert.deepEqual(component.figures[1], { key: 'users-total', label: 'Users', value: '0', foot: '+2 in 30 days' }, 'a metric without a value counts as zero');
        assert.dom('[data-test-overview-figure="organizations-total"]').containsText('12');
    });

    test('live checks come from the server', async function (assert) {
        this.capabilities = { health: true };
        this.responses['admin/health'] = {
            checked_at: new Date(Date.now() - 5 * MINUTE).toISOString(),
            checks: [
                {
                    key: 'queue',
                    title: 'Queue',
                    status: 'ok',
                    summary: '2 workers',
                    detail: 'horizon',
                    metric: { label: 'Latency', value: 12, unit: 'ms' },
                    action: { label: 'Open', route: 'console.admin.schedule-monitor' },
                },
                { key: 'mail', title: 'Mail', status: 'warning', detail: 'slow' },
                { key: 'odd', title: 'Odd', status: 'degraded' },
                { key: 'scheduler', title: 'Scheduler', status: 'critical', action: { url: 'https://docs.example.com' } },
            ],
        };
        this.responses['schedule-monitor/tasks'] = { tasks: [] };
        const component = await this.build();

        assert.true(component.isLive);
        assert.strictEqual(component.checkedLabel, 'checked 5 min ago');
        assert.deepEqual(component.checks[0], {
            key: 'queue',
            title: 'Queue',
            detail: '2 workers',
            hint: 'horizon',
            status: 'ok',
            label: 'OK',
            metric: 'Latency 12 ms',
            tone: 'ok',
            action: { label: 'Open', route: 'console.admin.schedule-monitor', url: undefined },
        });
        assert.deepEqual([component.checks[1].detail, component.checks[1].hint, component.checks[1].label, component.checks[1].action], ['slow', null, 'Warning', null]);
        assert.deepEqual([component.checks[2].detail, component.checks[2].label, component.checks[2].tone, component.checks[2].metric], ['', 'degraded', 'neutral', null]);
        assert.dom('[data-test-overview-check-metric]').hasText('Latency 12 ms');
        assert.dom('[data-test-overview-pending]').doesNotExist();

        assert.deepEqual(
            component.attention.map(({ id, text, action }) => [id, text, action?.label]),
            [
                ['scheduler', 'The scheduler has never run', 'Open'],
                ['mail', 'Mail: slow', undefined],
            ],
            'a live check without an action has none here either'
        );
        assert.deepEqual(this.badges()['jobs-and-schedule'], { count: '!', tone: 'crit', title: 'The scheduler is not running' });
        assert.deepEqual(this.badges().overview, { count: 2, tone: 'crit', title: '2 checks need attention' });

        component.health = { checks: [{ key: 'storage', title: 'Storage', status: 'critical', action: { route: 'console.admin.virtual' } }] };
        assert.deepEqual(component.attention[0].action, { route: 'console.admin.virtual', label: 'Open', url: undefined }, 'an action without a label reads Open');
        component.health = {};
        assert.deepEqual(component.checks, [], 'a report without checks has none');

        component.checkedAt = null;
        assert.strictEqual(component.checkedLabel, null);
    });

    test('a live server whose report failed falls back to what the console knows, on the current time', async function (assert) {
        this.capabilities = { health: true };
        this.fail['admin/health'] = true;
        this.fail['schedule-monitor/tasks'] = true;
        const component = await this.build();

        assert.strictEqual(component.health, null);
        assert.deepEqual(component.tasks, []);
        assert.strictEqual(component.checks[0].key, 'scheduler');
        assert.strictEqual(component.checkedAt.getTime(), component.now, 'checked when the answers came in');
    });

    test('capabilities already loaded are not asked for again', async function (assert) {
        const capabilities = this.owner.lookup('service:admin-capabilities');
        capabilities.capabilities = { health: true };
        capabilities.loaded = true;
        await this.build();

        assert.false(this.requests.some((request) => request.path === 'admin/capabilities'));
        assert.true(this.requests.some((request) => request.path === 'admin/health'));
    });

    test('empty answers leave every list empty', async function (assert) {
        this.responses = {};
        const component = await this.build();

        assert.deepEqual([component.tasks, component.runs, component.diagnostics, component.risks, component.gaps], [[], [], [], [], []]);
        assert.deepEqual(component.kpis, {});
        assert.strictEqual(component.backupsCheck, null);
        assert.strictEqual(component.updatesCheck, null);
        assert.strictEqual(component.failedJobsCheck, null);
        assert.deepEqual(
            component.checks.map(({ key, status, label }) => [key, status, label]),
            [
                ['scheduler', 'unknown', 'Unknown'],
                ['queue', 'critical', 'Missing'],
                ['mail', 'critical', 'Missing'],
                ['storage', 'critical', 'Missing'],
                ['realtime', 'critical', 'Missing'],
            ]
        );
        assert.strictEqual(component.schedulerCheck.detail, 'no task has run yet');
        assert.strictEqual(component.queueCheck.detail, 'not configured · worker heartbeat unknown');
        assert.strictEqual(component.queueCheck.tone, 'crit');
        assert.deepEqual(
            component.attention.map((item) => item.id),
            ['mail', 'storage', 'realtime'],
            'the queue is not repeated in attention'
        );
        assert.strictEqual(component.attention[1].action, null, 'storage has no action of its own');
        assert.deepEqual(this.badges()['jobs-and-schedule'], null);
    });

    test('the scheduler, from its heartbeat', async function (assert) {
        const component = this.at(await this.build());

        component.tasks = [{ name: 'a', last_started_at: ago(15 * MINUTE) }];
        assert.deepEqual([component.schedulerCheck.status, component.schedulerCheck.label, component.schedulerCheck.tone], ['warning', 'Stale', 'warn']);
        assert.ok(component.schedulerCheck.detail.endsWith('· 15 min'));

        component.tasks = [{ name: 'a', last_started_at: ago(2 * HOUR) }];
        assert.deepEqual([component.schedulerCheck.status, component.schedulerCheck.label], ['critical', 'Stale']);
        assert.strictEqual(component.attention[0].text, 'Scheduler has not run for 2 hours');

        component.updateBadges();
        assert.deepEqual(this.badges()['jobs-and-schedule'], { count: '!', tone: 'crit', title: 'The scheduler is not running' });
    });

    test('failed jobs', async function (assert) {
        const component = this.at(await this.build());

        component.kpis = { 'failed-jobs': kpi(7, 2) };
        assert.deepEqual(component.failedJobsCheck, {
            key: 'failed_jobs',
            title: 'Failed jobs',
            detail: '7 · 2 in 30 days',
            status: 'critical',
            label: '7',
            tone: 'crit',
            action: { label: 'Review', route: 'console.admin.schedule-monitor', query: { tab: 'failed' } },
        });
        assert.false(
            component.attention.some((item) => item.id === 'failed_jobs'),
            'failed jobs are not repeated in attention'
        );

        component.kpis = { 'failed-jobs': {} };
        assert.deepEqual([component.failedJobsCheck.detail, component.failedJobsCheck.label], ['0 · 0 in 30 days', 'None']);
    });

    test('backups, against their schedule', async function (assert) {
        const component = this.at(await this.build());
        const backups = (settings, lastSuccess = null) => ({ settings: { enabled: true, frequency: 'daily', ...settings }, last_success: lastSuccess });

        component.backups = backups({ enabled: false });
        component.runs = [];
        assert.deepEqual([component.backupsCheck.status, component.backupsCheck.label, component.backupsCheck.detail], ['warning', 'Off', 'scheduled backups are off']);
        assert.strictEqual(component.attention.find((item) => item.id === 'backups').text, 'Scheduled backups are off');

        component.backups = backups({});
        assert.deepEqual([component.backupsCheck.status, component.backupsCheck.label, component.backupsCheck.detail], ['critical', 'Never', 'no backup has succeeded yet']);
        assert.strictEqual(component.attention.find((item) => item.id === 'backups').text, 'No successful backup for Never');

        component.runs = [
            { status: 'failed', connection: 'mysql', started_at: ago(HOUR) },
            { status: 'completed', connection: 'sandbox', completed_at: ago(HOUR), size_bytes: 10 },
            { status: 'completed', connection: 'mysql', completed_at: ago(HOUR), size_bytes: 1536 },
        ];
        assert.deepEqual(
            [component.backupsCheck.status, component.backupsCheck.label, component.backupsCheck.detail],
            ['ok', 'OK', 'last good 2 Dec · mysql 1.5 KB'],
            "the main database's run of the newest day"
        );
        assert.deepEqual(component.backupsCheck.action, { label: 'Run now', run: 'backup' });
        assert.false(component.attention.some((item) => item.id === 'backups'));

        component.runs = [{ status: 'completed', database: 'fleetbase', completed_at: ago(30 * HOUR), size_bytes: 100 }];
        assert.deepEqual(
            [component.backupsCheck.status, component.backupsCheck.label, component.backupsCheck.detail],
            ['warning', '1 day', 'last good 1 Dec · fleetbase 100 B'],
            'past its slack, named by its database'
        );

        component.runs = [];
        component.backups = backups({ frequency: 'monthly' }, { connection: 'mysql', completed_at: ago(4 * DAY), size_bytes: 0 });
        assert.deepEqual([component.backupsCheck.status, component.backupsCheck.label], ['warning', '4 days'], 'an unknown frequency counts as daily, and the last success stands in');

        component.backups = backups({}, { connection: 'mysql', completed_at: ago(15 * DAY) });
        assert.deepEqual([component.backupsCheck.status, component.backupsCheck.label], ['critical', '15 days']);

        component.runs = [{ status: 'completed', connection: 'mysql', started_at: ago(HOUR) }];
        component.backups = backups({ frequency: 'hourly' }, { completed_at: ago(2 * HOUR) });
        assert.strictEqual(component.backupsCheck.status, 'ok', 'a run without a finish falls back to the last success');
    });

    test('mail, storage and realtime as configured; updates', async function (assert) {
        const component = this.at(await this.build());

        component.diagnostics = [{ title: 'Mail', value: 'OK', description: 'custom-driver' }];
        assert.strictEqual(component.mailCheck.detail, 'custom-driver · configured', 'an unknown driver by its name');
        assert.deepEqual(component.mailCheck.action, { label: 'Send test', panel: ['platform', 'messaging'] });

        component.updates = { checked: false };
        assert.deepEqual([component.updatesCheck.detail, component.updatesCheck.label, component.updatesCheck.status], ['— · not checked', 'Not checked', 'unknown']);
        component.updates = { checked: false, current: 'v0.9.0' };
        assert.strictEqual(component.updatesCheck.detail, 'v0.9.0 · not checked');

        component.updates = { current: 'v0.9.0', latest: 'v0.10.0', update_available: true };
        assert.deepEqual(
            [component.updatesCheck.detail, component.updatesCheck.label, component.updatesCheck.tone, component.updatesCheck.status],
            ['v0.9.0 · v0.10.0 available', 'Update', 'info', 'ok']
        );
        assert.deepEqual(component.updatesCheck.action, { label: 'Open', panel: ['maintenance', 'updates'] });

        component.updates = { current: 'v0.9.0', latest: 'v0.10.0', update_available: true, security: true };
        assert.deepEqual([component.updatesCheck.label, component.updatesCheck.tone, component.updatesCheck.status], ['Security fix', 'crit', 'critical']);
        component.updates = { current: 'v0.9.0', latest: 'v0.9.0', level: 'critical' };
        assert.strictEqual(component.updatesCheck.status, 'critical');

        component.updates = { current: 'v0.8.0', latest: 'v0.8.0', unsupported: true };
        assert.deepEqual([component.updatesCheck.tone, component.updatesCheck.status, component.updatesCheck.action], ['warn', 'warning', null]);
        assert.strictEqual(component.attention.find((item) => item.id === 'updates').action, null);
    });

    test('organizations to review, configuration gaps and stale purges need attention', async function (assert) {
        const component = this.at(await this.build());
        component.diagnostics = [
            { title: 'Queue', value: 'OK', description: 'redis' },
            { title: 'Mail', value: 'OK', description: 'ses' },
            { title: 'Filesystem', value: 'OK', description: 's3' },
            { title: 'Socket', value: 'OK', description: 'socketcluster' },
        ];
        component.tasks = [
            { name: 'purge:logs', last_started_at: ago(5 * DAY), is_stale: true },
            { name: 'backup:run', last_started_at: ago(MINUTE), is_stale: false },
        ];
        component.risks = [
            { title: 'Acme', value: 'Incomplete onboarding', description: 'acme', route: 'console.admin.organizations.details', routeModels: ['acme'] },
            { title: 'Beta', value: 'Missing owner', description: 'beta' },
            { title: 'Gamma', value: 'Status review', description: 'gamma' },
            { title: 'Delta', value: 'Unpaid invoices', description: 'delta' },
        ];
        component.gaps = [{ title: 'Google Maps' }];

        assert.deepEqual(
            component.attention.map(({ id, text }) => [id, text]),
            [
                ['org-acme', 'Acme has not finished onboarding'],
                ['org-beta', 'Beta has no owner'],
                ['org-gamma', 'Gamma needs a status review'],
                ['org-delta', 'Delta Unpaid invoices'],
                ['gap-Google Maps', 'Google Maps is not configured'],
                ['purges', 'Purge jobs last ran 27 Nov: logs are not trimmed'],
            ]
        );
        assert.deepEqual(component.attention[0].action, { label: 'Open', route: 'console.admin.organizations.details', models: ['acme'] });

        component.updateBadges();
        assert.strictEqual(this.badges().overview, null, 'nothing failing, no badge');

        component.updates = { current: 'v0.8.0', latest: 'v0.8.0', unsupported: true };
        component.updateBadges();
        assert.deepEqual(this.badges().overview, { count: 1, tone: 'warn', title: '1 checks need attention' }, 'only warnings badge in warn');

        await settled();
        assert.dom('[data-test-overview-attention-item="org-acme"]').containsText('Acme has not finished onboarding');
    });

    test('actions go where their check points, or run a backup', async function (assert) {
        const component = await this.build();

        assert.strictEqual(component.go(null), undefined);

        component.go({ route: 'console.admin.schedule-monitor' });
        component.go({ route: 'console.admin.schedule-monitor', query: { tab: 'failed' } });
        component.go({ route: 'console.admin.organizations.details', models: ['acme'] });
        component.go({ panel: ['platform', 'messaging'] });
        component.go({ panel: ['maintenance', 'backups'], query: { tab: 'runs' } });
        component.go({ label: 'Nothing' });
        assert.deepEqual(this.transitions, [
            ['console.admin.schedule-monitor'],
            ['console.admin.schedule-monitor', { queryParams: { tab: 'failed' } }],
            ['console.admin.organizations.details', 'acme'],
            ['console.admin.virtual', 'platform', { queryParams: { view: 'messaging' } }],
            ['console.admin.virtual', 'maintenance', { queryParams: { view: 'backups', tab: 'runs' } }],
        ]);

        const opened = [];
        const originalOpen = window.open;
        window.open = (...args) => opened.push(args);
        try {
            component.go({ url: 'https://docs.example.com' });
        } finally {
            window.open = originalOpen;
        }
        assert.deepEqual(opened, [['https://docs.example.com', '_blank', 'noopener']]);

        await click('[data-test-overview-check-action="backups"]');
        await flush();
        assert.deepEqual(this.requests.at(-1), { method: 'post', path: 'database-backups/run', payload: {} });
        assert.deepEqual(this.notifications().successes, ['Backup queued. It runs in the background; Backups shows its progress.']);

        this.fail.post = true;
        await component.runBackup.perform();
        assert.deepEqual(this.notifications().errors, ['post failed']);
    });

    test('Re-run checks loads again', async function (assert) {
        await this.build();
        const before = this.requests.filter((request) => request.path === 'schedule-monitor/tasks').length;

        await click('[data-test-overview-rerun]');
        await flush();
        assert.strictEqual(this.requests.filter((request) => request.path === 'schedule-monitor/tasks').length, before + 1);
    });
});

module('Unit | Component | admin/overview | formatMetric', function () {
    test('a metric as one short line', function (assert) {
        assert.strictEqual(formatMetric(null), null);
        assert.strictEqual(formatMetric(undefined), null);
        assert.strictEqual(formatMetric(''), null);
        assert.strictEqual(formatMetric(42), '42');
        assert.strictEqual(formatMetric({ label: 'Latency', value: 12, unit: 'ms' }), 'Latency 12 ms');
        assert.strictEqual(formatMetric({ value: 3 }), '3');
        assert.strictEqual(formatMetric({ label: 'Depth', value: null, unit: '' }), 'Depth');
        assert.strictEqual(formatMetric({}), null);
        assert.strictEqual(formatMetric({ label: 'Last run', value: 0.5, unit: 'minutes ago' }), 'Last run just now');
        assert.strictEqual(formatMetric({ label: 'Last run', value: 5, unit: 'minutes ago' }), 'Last run 5 min ago');
        assert.strictEqual(formatMetric({ value: 150, unit: 'minutes ago' }), '3 h ago');
        assert.strictEqual(formatMetric({ value: 22042, unit: 'minutes ago' }), '15 days ago');
        assert.strictEqual(formatMetric({ value: 'soon', unit: 'minutes ago' }), 'soon minutes ago', 'a value that is not a number is shown as it is');
    });
});
