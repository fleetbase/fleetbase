import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, fillIn, select, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminUsersSheetOrganizationsComponent from '@fleetbase/console/components/admin/users/sheet/organizations';

const MEMBERSHIPS = [
    { company_uuid: 'c1', company_name: 'Acme', status: 'active', role: 'Dispatcher', joined_at: '2026-01-02T12:00:00' },
    { company_uuid: 'c2', company_name: 'Beta', status: 'inactive', is_owner: true },
    { company_uuid: 'c3', company_name: 'Cee' },
];

module('Integration | Component | admin/users/sheet/organizations', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/users/sheet/organizations', AdminUsersSheetOrganizationsComponent);
        this.changed = 0;
        this.onChanged = () => this.changed++;
    });

    test('it lists every membership with its role and status', async function (assert) {
        stubAdminServices(this.owner, {});
        this.user = { uuid: 'uu1', memberships: MEMBERSHIPS };
        this.organization = { uuid: 'c1' };
        await render(hbs`<Admin::Users::Sheet::Organizations @user={{this.user}} @organization={{this.organization}} @onChanged={{this.onChanged}} />`);
        const component = this.captured.instance;

        assert.deepEqual(
            component.memberships.map((membership) => [membership.company_name, membership.joined, membership.statusLabel, membership.tone, membership.role, membership.isCurrent]),
            [
                ['Acme', '2 Jan 2026', 'Active', 'ok', 'Dispatcher', true],
                ['Beta', '—', 'Deactivated', 'critical', 'Owner', false],
                ['Cee', '—', 'Not activated', 'neutral', 'Member', false],
            ]
        );
        assert.strictEqual(component.summary, 'Member of 3 organizations');
        assert.deepEqual([component.candidates, component.pick, component.reason], [[], null, ''], 'nothing picked to add yet');
        assert.false(component.canAdd);
        assert.strictEqual(component.userKey, 'uu1');
    });

    test('without memberships it shows the organization it was opened from, or none', async function (assert) {
        stubAdminServices(this.owner, {});
        this.user = { id: 'u1', uuid: 'uu1', role_name: 'Driver', status: 'active', created_at: '2026-02-01T12:00:00' };
        this.organization = { uuid: 'c1', name: 'Acme', owner_uuid: 'uu1' };
        await render(hbs`<Admin::Users::Sheet::Organizations @user={{this.user}} @organization={{this.organization}} />`);
        const component = this.captured.instance;

        assert.deepEqual(
            component.memberships.map((membership) => [membership.company_name, membership.role, membership.joined, membership.isCurrent]),
            [['Acme', 'Owner', '1 Feb 2026', true]]
        );
        assert.strictEqual(component.summary, 'Member of 1 organization');

        this.set('organization', undefined);
        assert.deepEqual(component.memberships, []);
        this.set('user', undefined);
        assert.deepEqual(component.memberships, []);
        assert.strictEqual(component.userKey, undefined);
        this.set('user', { id: 'u1' });
        assert.strictEqual(component.userKey, 'u1');
    });

    test('activate, deactivate and remove a membership', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        this.user = { uuid: 'uu1', memberships: MEMBERSHIPS };
        await render(hbs`<Admin::Users::Sheet::Organizations @user={{this.user}} @onChanged={{this.onChanged}} />`);
        const component = this.captured.instance;
        const [acme, beta] = component.memberships;

        await component.setMembership.perform(acme, 'deactivate');
        assert.deepEqual(stubs.requests.at(-1), { method: 'patch', path: 'companies/c1/users/uu1/deactivate', data: undefined, options: undefined });
        await component.setMembership.perform(beta, 'activate');
        assert.deepEqual(stubs.notifications.success, ['Membership deactivated.', 'Membership activated.']);
        assert.strictEqual(this.changed, 2);

        component.askRemove(acme);
        assert.strictEqual(component.confirming, 'c1');
        component.cancelRemove();
        assert.strictEqual(component.confirming, null);
        component.askRemove(acme);
        await component.remove.perform(acme);
        assert.deepEqual(stubs.requests.at(-1), { method: 'delete', path: 'companies/c1/users/uu1', data: undefined, options: undefined });
        assert.strictEqual(component.confirming, null);
        assert.strictEqual(stubs.notifications.success.at(-1), 'Removed from Acme.');
        assert.strictEqual(this.changed, 3);

        stubs.routes['patch companies/c1/users/uu1/activate'] = new Error('no');
        stubs.routes['delete companies/c1/users/uu1'] = new Error('owner');
        await component.setMembership.perform(acme, 'activate');
        component.askRemove(acme);
        await component.remove.perform(acme);
        assert.deepEqual(stubs.notifications.serverError, ['no', 'owner']);
        assert.strictEqual(component.confirming, 'c1', 'a failed removal stays asked');
    });

    test('without @onChanged the actions still work', async function (assert) {
        const stubs = stubAdminServices(this.owner, { user_directory: true });
        this.user = { uuid: 'uu1', memberships: MEMBERSHIPS };
        await render(hbs`<Admin::Users::Sheet::Organizations @user={{this.user}} />`);
        const component = this.captured.instance;
        await component.setMembership.perform(component.memberships[0], 'activate');
        await component.remove.perform(component.memberships[0]);
        component.pick = { uuid: 'c9', name: 'Nine' };
        await component.add.perform();
        assert.strictEqual(stubs.notifications.serverError.length, 0);
    });

    test('add finds an organization the person is not in yet and records a reason', async function (assert) {
        const stubs = stubAdminServices(this.owner, { user_directory: true });
        stubs.routes['get admin/organizations'] = {
            organizations: [
                { uuid: 'c1', name: 'Acme' },
                { uuid: 'c9', name: 'Nine' },
            ],
        };
        this.user = { uuid: 'uu1', memberships: MEMBERSHIPS };
        await render(hbs`<Admin::Users::Sheet::Organizations @user={{this.user}} @onChanged={{this.onChanged}} />`);
        const component = this.captured.instance;

        assert.true(component.canAdd);
        await click('.console-admin-subhead-row button');
        assert.true(component.adding);
        assert.dom('[data-test-user-add-org]').exists();

        await fillIn('[data-test-user-add-org] input[type="search"]', 'a');
        assert.deepEqual(component.candidates, [], 'two letters at least');
        assert.strictEqual(stubs.requests.filter((request) => request.path === 'admin/organizations').length, 0);

        await fillIn('[data-test-user-add-org] input[type="search"]', ' ni ');
        assert.deepEqual(stubs.requests.at(-1).data, { query: 'ni', limit: 8 });
        assert.deepEqual(component.candidates, [{ uuid: 'c9', name: 'Nine' }], 'an organization they are in is left out');

        await select('[data-test-user-add-org] select', 'c9');
        assert.strictEqual(component.pick.name, 'Nine');
        await fillIn('input[aria-label="Reason"]', 'Support');
        await component.add.perform();
        assert.deepEqual(stubs.requests.at(-1), { method: 'post', path: 'admin/users/uu1/organizations', data: { company: 'c9', reason: 'Support' }, options: undefined });
        assert.deepEqual(stubs.notifications.success, ['Added to Nine.']);
        assert.false(component.adding);
        assert.strictEqual(this.changed, 1);

        component.toggleAdd();
        await settled();
        await select('[data-test-user-add-org] select', '');
        assert.strictEqual(component.pick, null);

        component.reason = '';
        component.pick = { uuid: 'c9', name: 'Nine' };
        stubs.routes['post admin/users/uu1/organizations'] = new Error('dup');
        await component.add.perform();
        assert.deepEqual(stubs.requests.at(-1).data, { company: 'c9', reason: null });
        assert.deepEqual(stubs.notifications.serverError, ['dup']);

        stubs.routes['get admin/organizations'] = {};
        await component.searchOrganizations.perform({ target: { value: 'nine' } });
        assert.deepEqual(component.candidates, []);
        component.candidates = [{}];
        stubs.routes['get admin/organizations'] = new Error('x');
        await component.searchOrganizations.perform({ target: { value: 'nine' } });
        assert.deepEqual(component.candidates, []);
    });
});
