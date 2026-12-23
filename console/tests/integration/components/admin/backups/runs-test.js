import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminBackupsRunsComponent from '@fleetbase/console/components/admin/backups/runs';

const HOUR = 60 * 60 * 1000;
const ago = (ms) => new Date(Date.now() - ms).toISOString();

const RUNS = [
    { id: 1, status: 'completed', connection: 'mysql', started_at: '2026-12-02T03:28:00Z', completed_at: ago(HOUR), size_bytes: 2048, duration_ms: 1500 },
    { id: 2, status: 'failed', database: 'fleetbase', error: 'disk full' },
    { id: 3, status: 'completed', pruned_at: '2026-12-01T00:00:00Z' },
    { id: 4, status: 'running' },
    { id: 5, status: 'pending' },
    { id: 6, status: 'mystery' },
    { id: 7 },
];

module('Integration | Component | admin/backups/runs', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/backups/runs', AdminBackupsRunsComponent);
        this.transitions = [];
        this.settingsOpened = 0;
        this.refreshed = 0;
        this.onSettings = () => this.settingsOpened++;
        this.onRefresh = () => this.refreshed++;
        const context = this;
        this.patchRouter = () =>
            Object.defineProperty(this.captured.instance, 'router', {
                configurable: true,
                value: { transitionTo: (...args) => context.transitions.push(args) },
            });
        this.originalOpen = window.open;
        this.opened = [];
        window.open = (...args) => this.opened.push(args);
    });

    hooks.afterEach(function () {
        window.open = this.originalOpen;
    });

    test('it lists each run with its status and actions waiting on their capabilities', async function (assert) {
        stubAdminServices(this.owner, {});
        this.runs = RUNS;
        await render(hbs`<Admin::Backups::Runs @runs={{this.runs}} @loaded={{true}} />`);

        const component = this.captured.instance;
        assert.deepEqual(
            component.rows.map((row) => [row.id, row.database, row.status.label, row.status.tone, row.isRestorable]),
            [
                [1, 'mysql', 'Completed', 'ok', true],
                [2, 'fleetbase', 'Failed', 'crit', false],
                [3, '—', 'Pruned', 'neutral', false],
                [4, '—', 'Running', 'info', false],
                [5, '—', 'Queued', 'neutral', false],
                [6, '—', 'mystery', 'neutral', false],
                [7, '—', '—', 'neutral', false],
            ]
        );
        const [first, second] = component.rows;
        assert.deepEqual([first.started, first.size, first.took], ['2 Dec 03:28', '2 KB', '1.5 s']);
        assert.strictEqual(second.statusTitle, 'disk full');
        assert.dom('[data-test-backup-run]').exists({ count: 7 });
        assert.dom('[data-test-backup-download="1"]').isDisabled();
        assert.dom('[data-test-backup-verify="1"]').isDisabled();
        assert.dom('[data-test-backup-restore="1"]').isDisabled();
        assert.strictEqual(component.downloadNote, 'Needs downloading backups on the server (core-api PR #360).');
        assert.strictEqual(component.verifyNote, 'Needs verifying backups on the server (core-api PR #360).');
        assert.strictEqual(component.restoreNote, 'Needs restoring backups on the server (core-api PR #360).');

        this.set('runs', undefined);
        assert.deepEqual(component.rows, []);
        assert.dom(this.element).containsText('No backups have run yet');
    });

    test('download opens a signed link; verify marks the run; failures are reported', async function (assert) {
        const stubs = stubAdminServices(this.owner, { backup_download: true, backup_verify: true, backup_restore: true });
        stubs.routes['get database-backups/runs/1/download'] = { url: 'https://files.test/backup.sql.gz' };
        stubs.routes['post database-backups/runs/1/verify'] = { verification: { ok: true, size: 2048, tables: 40, checksum: 'abcdef0123456789' } };
        this.runs = RUNS;
        await render(hbs`<Admin::Backups::Runs @runs={{this.runs}} @loaded={{true}} />`);
        const component = this.captured.instance;

        assert.strictEqual(component.downloadNote, 'Download through a link that expires');
        assert.strictEqual(component.verifyNote, 'Check the file: it opens, its checksum matches and its tables are there');
        assert.strictEqual(component.restoreNote, 'Restore this backup, with safeguards');

        await click('[data-test-backup-download="1"]');
        assert.deepEqual(this.opened, [['https://files.test/backup.sql.gz', '_blank', 'noopener']]);

        stubs.routes['get database-backups/runs/1/download'] = {};
        await component.download.perform(RUNS[0]);
        assert.strictEqual(this.opened.length, 1, 'no link, nothing opened');

        stubs.routes['get database-backups/runs/1/download'] = new Error('expired');
        await component.download.perform(RUNS[0]);
        assert.deepEqual(stubs.notifications.serverError, ['expired']);

        await click('[data-test-backup-verify="1"]');
        const summary = 'File checked: 2 KB, 40 tables, checksum abcdef012345';
        assert.deepEqual(stubs.notifications.success, [summary]);
        assert.deepEqual([component.rows[0].status, component.rows[0].statusTitle], [{ label: 'Verified', tone: 'ok' }, summary]);

        stubs.routes['post database-backups/runs/1/verify'] = { verification: { ok: true } };
        await component.verify.perform(RUNS[0]);
        assert.strictEqual(stubs.notifications.success.at(-1), 'File checked: —, ? tables, checksum ');

        stubs.routes['post database-backups/runs/1/verify'] = { verification: { ok: false, issues: ['bad gzip'] } };
        await component.verify.perform(RUNS[0]);
        assert.deepEqual(stubs.notifications.warning, ['File check failed: bad gzip']);
        assert.deepEqual(component.rows[0].status, { label: 'Check failed', tone: 'crit' });

        stubs.routes['post database-backups/runs/1/verify'] = {};
        await component.verify.perform(RUNS[0]);
        assert.strictEqual(stubs.notifications.warning.at(-1), 'File check failed: unknown problem');

        stubs.routes['post database-backups/runs/1/verify'] = new Error('no file');
        await component.verify.perform(RUNS[0]);
        assert.strictEqual(stubs.notifications.serverError.at(-1), 'no file');
    });

    test('Restore… opens the flow for the run, and its close refreshes after a restore', async function (assert) {
        stubAdminServices(this.owner, { backup_restore: true });
        this.runs = RUNS;
        await render(hbs`<Admin::Backups::Runs @runs={{this.runs}} @loaded={{true}} @onRefresh={{this.onRefresh}} />`);
        const component = this.captured.instance;

        assert.deepEqual(component.restoringList, []);
        await click('[data-test-backup-restore="1"]');
        assert.strictEqual(component.restoring, RUNS[0]);
        assert.dom('[data-test-backup-run="1"]').hasClass('is-selected');
        assert.dom('[data-test-admin-flow="backup-restore"]').exists();

        component.closeRestore();
        assert.strictEqual(component.restoring, null);
        assert.strictEqual(this.refreshed, 0, 'closed before restoring: nothing to refresh');

        component.restoreRun(RUNS[0]);
        assert.strictEqual(component.restoring, RUNS[0]);
        component.closeRestore({ restore: {} });
        assert.strictEqual(this.refreshed, 1);

        component.restoreRun();
        assert.strictEqual(component.restoring, null);

        await render(hbs`<Admin::Backups::Runs @runs={{this.runs}} @loaded={{true}} />`);
        this.captured.instance.closeRestore({ restore: {} });
        assert.ok(true, 'without @onRefresh a restore closes quietly');
    });

    test('the callout names why backups are behind and links to the cause', async function (assert) {
        stubAdminServices(this.owner, {});
        this.setProperties({ runs: [], settings: null, loaded: false, tasks: [], lastSuccess: null });
        await render(
            hbs`<Admin::Backups::Runs @runs={{this.runs}} @settings={{this.settings}} @loaded={{this.loaded}} @tasks={{this.tasks}} @lastSuccess={{this.lastSuccess}} @onSettings={{this.onSettings}} />`
        );
        this.patchRouter();
        const component = this.captured.instance;

        assert.strictEqual(component.callout, null, 'no settings yet');
        this.set('settings', { enabled: true });
        assert.strictEqual(component.callout, null, 'not loaded yet');

        this.set('loaded', true);
        this.set('settings', { enabled: false });
        assert.deepEqual(component.callout, { tone: 'warn', text: 'Scheduled backups are off: only Run backup now makes one.', link: 'Turn them on', go: 'settings' });
        await click('[data-test-backups-callout-link]');
        assert.strictEqual(this.settingsOpened, 1);

        this.set('settings', { enabled: true, frequency: 'hourly' });
        assert.deepEqual(component.callout, { tone: 'crit', text: 'No backup has succeeded yet.', link: 'Open Jobs and schedule', go: 'jobs' });
        await click('[data-test-backups-callout-link]');
        assert.deepEqual(this.transitions, [['console.admin.schedule-monitor']]);

        this.set('tasks', [{ last_started_at: '2026-12-02T03:28:00Z' }]);
        assert.deepEqual(component.callout, {
            tone: 'crit',
            text: 'No backup has succeeded yet: the scheduler has not run since 2 Dec.',
            link: 'Open Jobs and schedule',
            go: 'jobs',
        });

        this.set('tasks', [{ last_started_at: ago(60 * 1000) }]);
        this.set('runs', [{ id: 2, status: 'failed', error: 'disk full' }]);
        assert.deepEqual(component.callout, {
            tone: 'crit',
            text: 'No backup has succeeded yet: the last run failed (disk full).',
            link: 'Check the storage settings',
            go: 'settings',
        });
        this.set('runs', [{ id: 2, status: 'failed' }]);
        assert.strictEqual(component.callout.text, 'No backup has succeeded yet: the last run failed.');

        this.set('lastSuccess', { completed_at: ago(5 * HOUR) });
        assert.strictEqual(component.callout.text, 'No successful backup for 5 hours: the last run failed.', 'an hourly backup five hours old is stale');

        this.set('settings', { enabled: true });
        assert.deepEqual(component.callout, { tone: 'warn', text: 'The last run failed.' }, 'daily by default, so five hours is fresh');
        this.set('runs', [{ id: 2, status: 'failed', error: 'disk full' }]);
        assert.deepEqual(component.callout, { tone: 'warn', text: 'The last run failed: disk full' });
        await settled();
        assert.dom('[data-test-backups-callout-link]').doesNotExist();

        this.set('lastSuccess', null);
        this.set('runs', [{ id: 1, status: 'completed', completed_at: ago(HOUR) }]);
        assert.strictEqual(component.callout, null, 'the newest completed run is fresh');
    });

    test('following settings without @onSettings does nothing', async function (assert) {
        stubAdminServices(this.owner, {});
        await render(hbs`<Admin::Backups::Runs />`);
        assert.strictEqual(this.captured.instance.follow('settings'), undefined);
        assert.dom(this.element).doesNotContainText('No backups have run yet', 'the empty state waits until loaded');

        await render(hbs`<Admin::Backups::Runs @settings={{hash enabled=true}} @loaded={{true}} />`);
        assert.deepEqual(this.captured.instance.callout, { tone: 'crit', text: 'No backup has succeeded yet.', link: 'Open Jobs and schedule', go: 'jobs' }, 'no runs and no tasks');
    });
});
