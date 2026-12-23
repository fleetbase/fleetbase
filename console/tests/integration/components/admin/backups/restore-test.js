import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, fillIn, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { format } from 'date-fns';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminBackupsRestoreComponent from '@fleetbase/console/components/admin/backups/restore';

const RUN = { id: 'run1', connection: 'mysql', database: 'fleetbase', started_at: '2026-12-02T03:28:00Z', size_bytes: 1536, disk: 's3', duration_ms: 90000 };

module('Integration | Component | admin/backups/restore', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/backups/restore', AdminBackupsRestoreComponent);
        this.run = RUN;
        this.closed = [];
        this.onClose = (result) => this.closed.push(result);
    });

    test('it restores into a new database through every step', async function (assert) {
        const stubs = stubAdminServices(this.owner, { backup_verify: true, backup_restore: true });
        stubs.routes['post database-backups/runs/run1/verify'] = { verification: { ok: true, size: 2048, tables: 42, app_version: 'v0.10.0' } };
        stubs.routes['post admin/confirm/challenge'] = { method: 'authenticator' };
        stubs.routes['post admin/confirm'] = { confirm_token: 'tok' };
        stubs.routes['post database-backups/restores'] = { restore: { id: 'r1', status: 'completed', steps: [] } };
        await render(hbs`<Admin::Backups::Restore @run={{this.run}} @onClose={{this.onClose}} />`);

        const component = this.captured.instance;
        assert.strictEqual(component.title, 'Restore from 2 Dec 03:28');
        assert.strictEqual(component.runLine, '1.5 KB · taken 2 Dec 03:28 UTC · s3');
        assert.strictEqual(component.phrase, 'restore fleetbase 2 Dec');
        assert.strictEqual(component.databaseName, `fleetbase_restore_${format(new Date(), 'yyyyMMdd')}`);
        assert.dom('[data-test-restore-check="ok"]').hasText('File checked: it opens and its checksum matches (2 KB, 42 tables, from v0.10.0).');

        await click('[data-test-restore-target="new"]');
        assert.true(component.isNew);
        await fillIn('[data-test-restore-database]', 'bad name!');
        assert.false(component.canContinue, 'a new database needs a plain name');
        assert.dom('[data-test-flow-next]').isDisabled();
        await fillIn('[data-test-restore-database]', ' fleetbase_copy ');
        assert.true(component.canContinue);

        await click('[data-test-flow-next]');
        assert.dom('[data-test-restore-safeguards]').containsText('fleetbase_copy');
        assert.dom('[data-test-restore-safeguards]').containsText('≈ 3 min');

        await click('[data-test-flow-next]');
        assert.dom(this.element).containsText('fleetbase is restored into a new database, fleetbase_copy.');
        await fillIn('[data-test-flow-phrase]', 'restore fleetbase 2 Dec');
        await fillIn('[data-test-flow-code]', '123456');
        await click('[data-test-flow-submit]');

        assert.deepEqual(stubs.requests.at(-1), {
            method: 'post',
            path: 'database-backups/restores',
            data: { run: 'run1', target: 'new', safety_backup: true, maintenance_mode: true, pause_jobs: true, phrase: 'restore fleetbase 2 Dec', database: 'fleetbase_copy' },
            options: { headers: { 'X-Admin-Confirm': 'tok' }, rawError: true },
        });
        assert.dom('[data-test-restore-progress="completed"]').exists('the result is the restore as it runs');

        await click('[data-test-flow-done]');
        assert.strictEqual(this.closed.length, 1);
    });

    test('restoring over this instance warns what is lost; a run without names falls back', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['post database-backups/restores'] = null;
        this.run = undefined;
        await render(hbs`<Admin::Backups::Restore @run={{this.run}} />`);

        const component = this.captured.instance;
        assert.strictEqual(stubs.requests.length, 0, 'the file is not checked without the capability');
        assert.deepEqual(component.run, {});
        assert.strictEqual(component.database, 'database');
        assert.strictEqual(component.connection, 'database');
        assert.strictEqual(component.estimate, '≈ 1 min', 'at least a minute');
        assert.strictEqual(component.runLine, '— · taken — UTC');
        assert.deepEqual(component.check, {
            tone: 'warn',
            icon: 'circle-info',
            text: 'The restore checks the file before anything changes. Needs verifying backups on the server (core-api PR #360).',
        });
        assert.true(component.canContinue);
        assert.strictEqual(component.confirmNote, 'Everything written since — is replaced. Everyone is signed out and the API answers 503 until the restore finishes.');

        assert.deepEqual(await component.submit(null), { restore: null });
        assert.deepEqual(stubs.requests.at(-1).data, { run: undefined, target: 'this', safety_backup: true, maintenance_mode: true, pause_jobs: true, phrase: 'restore database —' });
        assert.deepEqual(stubs.requests.at(-1).options.headers, {});

        this.set('run', { connection: 'pgsql' });
        assert.strictEqual(component.database, 'pgsql', 'the connection names the database when the run does not');
        await click('[data-test-flow-next]');
        assert.dom('[data-test-restore-safeguards]').containsText('Data written after');
    });

    test('a file that fails its check, or cannot be checked, stops the restore', async function (assert) {
        const stubs = stubAdminServices(this.owner, { backup_verify: true });
        stubs.routes['post database-backups/runs/run1/verify'] = { verification: { ok: false, issues: ['checksum mismatch', 'truncated'] } };
        await render(hbs`<Admin::Backups::Restore @run={{this.run}} />`);

        const component = this.captured.instance;
        assert.strictEqual(component.check.text, 'The file failed its check: checksum mismatch; truncated.');
        assert.false(component.canContinue);

        stubs.routes['post database-backups/runs/run1/verify'] = { verification: { ok: false } };
        await component.verify.perform();
        assert.strictEqual(component.check.text, 'The file failed its check: unknown problem.');

        stubs.routes['post database-backups/runs/run1/verify'] = { verification: { ok: true, size: 10 } };
        await component.verify.perform();
        assert.strictEqual(component.check.text, 'File checked: it opens and its checksum matches (10 B).');

        stubs.routes['post database-backups/runs/run1/verify'] = new Error('timeout');
        await component.verify.perform();
        assert.deepEqual(component.check, { tone: 'crit', icon: 'triangle-exclamation', text: 'The file could not be checked: timeout' });
        assert.false(component.canContinue);

        stubs.routes['post database-backups/runs/run1/verify'] = () => {
            throw { errors: ['No such file'] };
        };
        await component.verify.perform();
        assert.strictEqual(component.verifyError, 'No such file');

        stubs.routes['post database-backups/runs/run1/verify'] = () => {
            throw {};
        };
        await component.verify.perform();
        assert.strictEqual(component.verifyError, 'the server did not answer');

        stubs.routes['post database-backups/runs/run1/verify'] = null;
        await component.verify.perform();
        assert.strictEqual(component.verification, null, 'an empty answer is no verification');
    });

    test('the check shows while it runs', async function (assert) {
        const stubs = stubAdminServices(this.owner, { backup_verify: true });
        let resolve;
        stubs.routes['post database-backups/runs/run1/verify'] = () => new Promise((r) => (resolve = r));
        await render(hbs`<Admin::Backups::Restore @run={{this.run}} />`);

        const component = this.captured.instance;
        assert.deepEqual(component.check, { tone: 'info', icon: 'spinner', text: 'Checking the file…' });
        assert.false(component.canContinue);
        resolve({ verification: { ok: true } });
        await settled();
        assert.strictEqual(component.check.tone, 'ok');
    });

    test('a failed restore offers its fresh backup, by object or by id', async function (assert) {
        stubAdminServices(this.owner, {});
        this.runs = [{ id: 'safe1', started_at: '2026-12-03T00:00:00Z' }];
        await render(hbs`<Admin::Backups::Restore @run={{this.run}} @runs={{this.runs}} />`);

        const component = this.captured.instance;
        assert.strictEqual(component.safetyRun(null), null);
        assert.strictEqual(component.safetyRun({}), null);
        assert.deepEqual(component.safetyRun({ safety_run: { id: 'obj' } }), { id: 'obj' });
        assert.strictEqual(component.safetyRun({ safety_run: 'safe1' }), this.runs[0], 'an id found among the runs');
        assert.deepEqual(component.safetyRun({ safety_run: 'other', created_at: '2026-12-04T00:00:00Z' }), {
            id: 'other',
            connection: 'mysql',
            database: 'fleetbase',
            started_at: '2026-12-04T00:00:00.000Z',
        });
        assert.strictEqual(component.safetyRun({ safety_run: 'other' }).started_at, undefined, 'without a date, no start');

        this.set('runs', undefined);
        assert.strictEqual(component.safetyRun({ safety_run: 'safe1' }).id, 'safe1', 'without runs it is built from the restore');
    });
});
