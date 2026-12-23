import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, fillIn, settled, findAll } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { format } from 'date-fns';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminUsersListComponent, { roleLabel, USER_VIEWS } from '@fleetbase/console/components/admin/users/list';

const USERS = [
    {
        public_id: 'user_1',
        name: 'Ron',
        email: 'ron@acme.test',
        primary_organization: { name: 'Acme' },
        organizations_count: 3,
        role: 'admin',
        is_admin: true,
        two_fa_enabled: true,
        status: 'active',
        last_login: new Date().toISOString(),
    },
    { uuid: 'uu2', name: 'Bea', type: 'customer', status: 'suspended', last_login: '2026-12-02T12:00:00' },
    { uuid: 'uu3', name: 'Cy', role: 'contact', last_login: 'bad' },
];

module('Integration | Component | admin/users/list', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/users/list', AdminUsersListComponent);
        this.stopped = 0;
        this.onStopPicking = () => this.stopped++;
    });

    test('roleLabel reads the server role, then the user type', function (assert) {
        assert.strictEqual(roleLabel({ role: 'owner' }), 'Owner');
        assert.strictEqual(roleLabel({ role: 'contact' }), 'Contact');
        assert.strictEqual(roleLabel({ is_admin: true }), 'Admin');
        assert.strictEqual(roleLabel({ type: 'driver' }), 'Driver');
        assert.strictEqual(roleLabel({ role_name: 'Dispatcher' }), 'Dispatcher');
        assert.strictEqual(roleLabel(null), 'Member');
    });

    test('it lists everyone with counts per view and pages', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get admin/users'] = { users: USERS, counts: { all: 40, admins: 1 }, meta: { total: 40, last_page: 2 } };
        await render(hbs`<Admin::Users::List />`);
        const component = this.captured.instance;

        assert.deepEqual(stubs.requests[0].data, { view: 'all', page: 1, limit: 25 });
        assert.deepEqual(
            component.rows.map((row) => [row.id, row.email, row.organization, row.more, row.role, row.status.key, row.twoFa, row.lastLogin]),
            [
                ['user_1', 'r***@acme.test', 'Acme', 2, 'Admin', 'active', true, 'Today'],
                ['uu2', '—', '—', 0, 'Customer', 'suspended', false, format(new Date('2026-12-02T12:00:00'), 'd MMM')],
                ['uu3', '—', '—', 0, 'Contact', 'not_activated', false, '—'],
            ]
        );
        assert.deepEqual(
            component.viewTabs.map((view) => view.count),
            [40, 1, undefined, undefined, undefined, undefined]
        );
        assert.strictEqual(component.summary, '40 people · open a row for the user sheet');
        assert.true(component.filtersExtended, 'users that carry a role');
        assert.true(component.hasNext);
        assert.false(component.hasPrevious);
        assert.strictEqual(component.lastLogin(null), '—');

        await click(findAll('.console-admin-pager button')[1]);
        assert.deepEqual(stubs.requests.at(-1).data, { view: 'all', page: 2, limit: 25 });
        assert.true(component.hasPrevious);
        await click(findAll('.console-admin-pager button')[0]);
        assert.strictEqual(component.page, 1);

        await click('[data-test-user-view="admins"]');
        assert.deepEqual(stubs.requests.at(-1).data, { view: 'admins', page: 1, limit: 25 });
        assert.true(component.isAdmins);
        assert.deepEqual(component.adminsWithoutTwoFa, ['Bea', 'Cy']);
        assert.dom(this.element).containsText('Bea, Cy');

        await fillIn('input[aria-label="Search users"]', 'ron');
        assert.deepEqual(stubs.requests.at(-1).data, { view: 'admins', page: 1, limit: 25, query: 'ron' });

        component.setFilter({ company: { uuid: 'c1' }, role: 'owner', twoFactor: 'on', sort: 'name' });
        await settled();
        assert.deepEqual(stubs.requests.at(-1).data, { view: 'admins', page: 1, limit: 25, query: 'ron', company: 'c1', role: 'owner', two_factor: 'on', sort: 'name' });
        component.setFilter({ company: null, sort: '-created_at' });
        await settled();
        assert.deepEqual([component.role, component.twoFactor], [null, null], 'role and 2FA default to none');
    });

    test('an empty or failed answer, and one person', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get admin/users'] = null;
        await render(hbs`<Admin::Users::List />`);
        const component = this.captured.instance;

        assert.deepEqual([component.users, component.counts, component.meta], [[], {}, {}]);
        assert.false(component.hasNext);
        assert.false(component.filtersExtended);
        component.role = 'driver';
        assert.true(component.filtersExtended, 'a role filter keeps the filter extended');
        component.role = null;

        stubs.routes['get admin/users'] = { users: [{ uuid: 'x', name: 'X' }] };
        await component.load.perform();
        assert.strictEqual(component.summary, '1 person · open a row for the user sheet');
        component.meta = null;
        assert.strictEqual(component.summary, '1 person · open a row for the user sheet');
        assert.false(component.hasNext);

        stubs.routes['get admin/users'] = new Error('x');
        await component.load.perform();
        assert.deepEqual(component.users, []);
        assert.strictEqual(component.summary, '0 people · open a row for the user sheet');
        await settled();
        assert.dom(this.element).containsText('Nobody here');
    });

    test('a row opens the user sheet; its menu runs a flow', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get admin/users'] = { users: USERS };
        await render(hbs`<Admin::Users::List />`);
        const component = this.captured.instance;

        await click('[data-test-user-row="uu2"] td:nth-child(2)');
        assert.strictEqual(component.open, 'uu2');
        assert.dom('[data-test-user-sheet="uu2"]').exists();
        component.close();
        assert.strictEqual(component.open, null);

        await click('[data-test-user-row="uu2"] [data-test-admin-menu-trigger]');
        assert.strictEqual(component.open, null, 'the menu cell does not open the row');
        await click('[data-test-user-row="uu2"] td.is-menu');
        assert.strictEqual(component.open, null, 'nor does a click beside the menu in its cell');

        component.run(component.rows[0], { id: 'suspend', disabled: true });
        assert.strictEqual(component.flow, null);
        component.run(component.rows[0], { id: 'impersonate', isLegacy: true });
        assert.deepEqual(component.flow, { id: 'impersonate', user: USERS[0], isLegacy: true });

        const loads = stubs.requests.filter((request) => request.path === 'admin/users').length;
        component.closeFlow();
        assert.strictEqual(stubs.requests.filter((request) => request.path === 'admin/users').length, loads);
        component.flow = { id: 'x', user: USERS[0] };
        component.closeFlow({ title: 'done' });
        await settled();
        assert.strictEqual(stubs.requests.filter((request) => request.path === 'admin/users').length, loads + 1);
    });

    test('Grant admin… picks a person from everyone', async function (assert) {
        const stubs = stubAdminServices(this.owner, { user_admin_grant: true });
        stubs.routes['get admin/users'] = { users: USERS };
        this.picking = false;
        await render(hbs`<Admin::Users::List @picking={{this.picking}} @onStopPicking={{this.onStopPicking}} />`);
        const component = this.captured.instance;

        await click('[data-test-user-view="admins"]');
        this.set('picking', true);
        await settled();
        assert.strictEqual(component.view, 'all', 'picking starts from everyone');
        assert.true(component.picking);

        this.set('picking', false);
        await settled();
        this.set('picking', true);
        await settled();
        assert.strictEqual(component.view, 'all', 'already on everyone');

        await click('[data-test-user-row="uu2"] td:nth-child(2)');
        assert.strictEqual(this.stopped, 1);
        assert.deepEqual(component.flow, { id: 'grant-admin', user: USERS[1] });
        assert.strictEqual(component.open, null);

        await render(hbs`<Admin::Users::List @picking={{true}} />`);
        this.captured.instance.select(this.captured.instance.rows[0]);
        assert.strictEqual(this.captured.instance.flow.id, 'grant-admin', 'without @onStopPicking it still picks');
        assert.strictEqual(USER_VIEWS.length, 6);
    });
});
