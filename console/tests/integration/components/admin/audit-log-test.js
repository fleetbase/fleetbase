import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, settled, click, fillIn } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminAuditLogComponent, { flatten, changesOf, changeSummary, actionLabel, whereOf } from '@fleetbase/console/components/admin/audit-log';

/**
 * Lets the task's fetch (a native promise, which settled() does not track) resolve.
 */
function flush() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

const SECRET = '••••••';

const ENTRIES = [
    {
        id: 'log-1',
        created_at: '2026-12-17T02:41:00Z',
        admin: { name: 'Ron' },
        action: 'settings.mail.updated',
        group: 'platform',
        subject_type: 'setting',
        subject_name: 'Mail',
        before: { mail: { mailer: 'ses' } },
        after: { mail: { mailer: 'smtp' } },
    },
    {
        public_id: 'log-2',
        created_at: '2026-12-17T03:00:00Z',
        admin_name: 'Ada',
        action: 'organization.suspended',
        group: 'people',
        subject_type: 'company',
        subject_name: 'Acme',
        reason: 'unpaid',
    },
    { uuid: 'log-3', created_at: '2026-12-17T04:00:00Z', title: 'Backup restored', where: 'Maintenance › Backups' },
];

module('Unit | Component | admin/audit-log | helpers', function () {
    test('flatten reads nested settings field by field; arrays and scalars are values', function (assert) {
        assert.deepEqual(flatten({ mail: { mailer: 'ses', from: { name: 'A' } }, tags: ['a', 'b'], on: true }), {
            'mail.mailer': 'ses',
            'mail.from.name': 'A',
            tags: ['a', 'b'],
            on: true,
        });
        assert.deepEqual(flatten('alone'), {}, 'a scalar without a name has no field');
        assert.deepEqual(flatten(null), {});
    });

    test('changesOf lists the fields that changed, and a secret even when it reads the same', function (assert) {
        assert.deepEqual(
            changesOf({
                before: { mailer: 'ses', host: 'a', password: SECRET, from: '' },
                after: { mailer: 'smtp', host: 'a', password: SECRET, port: 25, extra: undefined },
            }),
            [
                { field: 'mailer', before: 'ses', after: 'smtp' },
                { field: 'password', before: SECRET, after: SECRET },
                { field: 'from', before: '—', after: '—' },
                { field: 'port', before: '—', after: '25' },
            ],
            'unchanged fields are left out; blank and missing read as a dash'
        );
        assert.deepEqual(changesOf({ before: { ids: [1] }, after: { ids: [1, 2] } }), [{ field: 'ids', before: '[1]', after: '[1,2]' }], 'an array reads as JSON');
        assert.deepEqual(changesOf({ before: { note: 'x' }, after: { note: null } }), [{ field: 'note', before: 'x', after: '—' }]);
        assert.deepEqual(changesOf(null), []);
        assert.deepEqual(changesOf({}), []);
    });

    test('changeSummary: one change as before → after, several by name, none by its reason', function (assert) {
        assert.strictEqual(changeSummary({ before: { a: 'ses' }, after: { a: 'smtp' } }), 'ses → smtp');
        assert.strictEqual(changeSummary({ after: { a: 'smtp' } }), '→ smtp', 'a field set for the first time');
        assert.strictEqual(changeSummary({ before: { mail: { from_name: 'A', mailer: 'x' } }, after: { mail: { from_name: 'B', mailer: 'y' } } }), 'from name, mailer');
        assert.strictEqual(changeSummary({ reason: 'unpaid' }), 'reason: unpaid');
        assert.strictEqual(changeSummary({}), '—');
        assert.strictEqual(changeSummary(null), '—');
    });

    test('actionLabel reads an action as words, settings ones as "… settings saved"', function (assert) {
        assert.strictEqual(actionLabel({ title: 'Backup restored', action: 'x.y' }), 'Backup restored');
        assert.strictEqual(actionLabel({ action: 'settings.mail.updated' }), 'Mail settings saved');
        assert.strictEqual(actionLabel({ action: 'settings.rate_limits.reset' }), 'Rate limits settings reset');
        assert.strictEqual(actionLabel({ action: 'settings.saved' }), 'Settings saved', 'two parts are read as they are');
        assert.strictEqual(actionLabel({ action: 'organization.two-fa_reset' }), 'Organization two fa reset');
        assert.strictEqual(actionLabel({}), '—');
        assert.strictEqual(actionLabel(null), '—');
    });

    test('whereOf: the place given, the subject touched, else the group and setting', function (assert) {
        assert.strictEqual(whereOf({ where: 'Maintenance › Backups', subject_name: 'Acme' }), 'Maintenance › Backups');
        assert.strictEqual(whereOf({ subject_type: 'company', subject_name: 'Acme', group: 'people' }), 'Acme');
        assert.strictEqual(whereOf({ subject_type: 'setting', subject_name: 'Mail', group: 'platform' }), 'Platform › Mail');
        assert.strictEqual(whereOf({ group: 'billing' }), 'Billing');
        assert.strictEqual(whereOf({ group: 'unknown' }), '—');
        assert.strictEqual(whereOf(null), '—');
    });
});

module('Integration | Component | admin/audit-log', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.response = { audit_logs: ENTRIES, meta: { current_page: 1, last_page: 1 } };
        this.fail = {};

        class FetchStub extends Service {
            get(path, query) {
                context.requests.push({ method: 'get', path, query });
                if (context.fail.get) {
                    return Promise.reject(new Error('get failed'));
                }
                return Promise.resolve(typeof context.response === 'function' ? context.response(query) : context.response);
            }
            download(path, query, options) {
                context.requests.push({ method: 'download', path, query, options });
                return context.fail.download ? Promise.reject(new Error('download failed')) : Promise.resolve();
            }
        }
        class NotificationsStub extends Service {
            errors = [];
            serverError(error) {
                this.errors.push(error.message);
            }
        }

        this.owner.register('service:fetch', FetchStub);
        this.owner.register('service:notifications', NotificationsStub);
        this.notifications = () => this.owner.lookup('service:notifications');

        const captured = captureComponent(this.owner, 'admin/audit-log', AdminAuditLogComponent);
        this.build = async () => {
            await render(hbs`<Admin::AuditLog />`);
            await flush();
            await settled();
            return captured.instance;
        };
    });

    test('it lists every entry: when, who, the action, where and the change', async function (assert) {
        const component = await this.build();

        assert.deepEqual(this.requests[0], { method: 'get', path: 'admin/audit-logs', query: { page: 1, limit: 50 } });
        assert.deepEqual(
            component.rows.map(({ id, who, action, where, change }) => ({ id, who, action, where, change })),
            [
                { id: 'log-1', who: 'Ron', action: 'Mail settings saved', where: 'Platform › Mail', change: 'ses → smtp' },
                { id: 'log-2', who: 'Ada', action: 'Organization suspended', where: 'Acme', change: 'reason: unpaid' },
                { id: 'log-3', who: '—', action: 'Backup restored', where: 'Maintenance › Backups', change: '—' },
            ],
            'an entry is known by its id, public id or uuid'
        );
        assert.dom('[data-test-audit-row]').exists({ count: 3 });
        assert.dom('[data-test-audit-row="log-1"]').containsText('Mail settings saved');
        assert.dom('[data-test-audit-row="log-1"]').containsText('ses → smtp');
        assert.dom('[data-test-audit-view="all"]').hasAttribute('aria-selected', 'true');
        assert.notOk(component.hasMore, 'one page');
        assert.dom('.console-admin-table-more').doesNotExist();
    });

    test('a row opens its sheet with the change field by field; closing clears it', async function (assert) {
        const component = await this.build();

        await click('[data-test-audit-row="log-1"] button');
        assert.strictEqual(component.selected, ENTRIES[0]);
        assert.deepEqual(component.changes, [{ field: 'mail.mailer', before: 'ses', after: 'smtp' }]);
        assert.dom('[data-test-audit-row="log-1"]').hasClass('is-selected');
        assert.dom('[data-test-audit-sheet]').exists();

        component.close();
        await settled();
        assert.strictEqual(component.selected, null);
        assert.deepEqual(component.changes, []);
        assert.dom('[data-test-audit-sheet]').doesNotExist();
    });

    test('a view asks for its group from the first page; All asks for none', async function (assert) {
        const component = await this.build();

        await click('[data-test-audit-view="security"]');
        await flush();
        assert.strictEqual(component.view, 'security');
        assert.deepEqual(this.requests.at(-1).query, { page: 1, limit: 50, group: 'security' });
        assert.dom('[data-test-audit-view="security"]').hasAttribute('aria-selected', 'true');

        await click('[data-test-audit-view="all"]');
        await flush();
        assert.deepEqual(this.requests.at(-1).query, { page: 1, limit: 50 });
    });

    test('a search waits for the typing to stop, then asks from the first page', async function (assert) {
        const component = await this.build();
        component.page = 3;

        await fillIn('[aria-label="Search actions"]', 'mail');
        await flush();
        assert.strictEqual(component.query, 'mail');
        assert.strictEqual(component.page, 1);
        assert.deepEqual(this.requests.at(-1).query, { page: 1, limit: 50, query: 'mail' });
    });

    test('Show more appends the next page until the last', async function (assert) {
        this.response = (query) =>
            query.page === 1 ? { audit_logs: ENTRIES.slice(0, 2), meta: { current_page: 1, last_page: 2 } } : { audit_logs: ENTRIES.slice(2), meta: { current_page: 2, last_page: 2 } };
        const component = await this.build();

        assert.true(component.hasMore);
        await click('.console-admin-table-more button');
        await flush();
        await settled();

        assert.strictEqual(component.page, 2);
        assert.deepEqual(this.requests.at(-1).query, { page: 2, limit: 50 });
        assert.deepEqual(
            component.entries.map((entry) => entry.id ?? entry.public_id ?? entry.uuid),
            ['log-1', 'log-2', 'log-3']
        );
        assert.false(component.hasMore);
        assert.dom('.console-admin-table-more').doesNotExist();
    });

    test('an empty log says when recording started', async function (assert) {
        this.response = null;
        const component = await this.build();

        assert.deepEqual(component.entries, []);
        assert.strictEqual(component.meta, null);
        assert.dom('[data-test-audit-table]').doesNotExist();
        assert.dom('.console-admin-pending').containsText('Nothing recorded here yet');
    });

    test('a load that fails shows the warning until one works', async function (assert) {
        this.fail.get = true;
        const component = await this.build();

        assert.true(component.failed);
        assert.dom('.console-admin-pending').containsText('The audit log could not be loaded');

        this.fail.get = false;
        await component.load.perform();
        await settled();
        assert.false(component.failed);
        assert.dom('[data-test-audit-table]').exists();
    });

    test('Export downloads the log as filtered; a failure is reported', async function (assert) {
        const component = await this.build();
        component.view = 'people';

        await component.export.perform();
        assert.deepEqual(this.requests.at(-1), {
            method: 'download',
            path: 'admin/audit-logs/export',
            query: { page: 1, limit: 50, group: 'people' },
            options: { fileName: 'admin-audit-log.csv' },
        });

        this.fail.download = true;
        await component.export.perform();
        assert.deepEqual(this.notifications().errors, ['download failed']);
    });
});
