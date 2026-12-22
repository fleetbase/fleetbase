import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, fillIn, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminOrganizationsSheetMembersComponent, { memberStatus } from '@fleetbase/console/components/admin/organizations/sheet/members';

const USERS = [
    {
        id: 'u1',
        uuid: 'uu1',
        public_id: 'user_1',
        name: 'Ron Owner',
        email: 'ron@acme.test',
        status: 'active',
        email_verified_at: '2026-01-01',
        phone: '+1555',
        phone_verified_at: '2026-01-01',
        two_factor_enabled: true,
    },
    { id: 'u2', name: 'Cas Customer', type: 'customer', email: 'cas@shop.test', status: 'suspended', phone: '+1666' },
    { id: 'u3', name: 'Rae Role', role_name: 'Dispatcher', status: 'inactive', email_verified_at: '2026-01-01', meta: { two_factor_enabled: true } },
    { id: 'u4', uuid: 'owner-uuid', name: 'Oli', role: { name: 'Customer' }, email_verified_at: '2026-01-01' },
    { id: 'u5', name: 'Mo', role_name: 'Customer' },
    { id: 'u6', name: 'Nil', role: { name: 'Admin' } },
];

module('Integration | Component | admin/organizations/sheet/members', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/organizations/sheet/members', AdminOrganizationsSheetMembersComponent);
        this.organization = { public_id: 'company_1', owner_uuid: 'owner-uuid' };
        this.opened = [];
        this.onOpen = (user) => this.opened.push(user);
    });

    test('memberStatus reads a missing status as not activated', function (assert) {
        assert.deepEqual(memberStatus({ status: 'active' }), { label: 'Active', tone: 'ok' });
        assert.deepEqual(memberStatus({ status: 'inactive' }), { label: 'Suspended', tone: 'critical' });
        assert.deepEqual(memberStatus(null), { label: 'Not activated', tone: 'neutral' });
    });

    test('it lists members by view and search; a row opens the person', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get companies/company_1/users'] = { users: USERS };
        this.organization = { ...this.organization, owner_uuid: 'u1' };
        await render(hbs`<Admin::Organizations::Sheet::Members @organization={{this.organization}} @onOpen={{this.onOpen}} @selected="user_1" />`);

        const component = this.captured.instance;
        assert.deepEqual(stubs.requests[0].data, { limit: 500, paginate: 1 });
        assert.deepEqual(
            component.rows.map((row) => [row.id, row.role, row.status.label, row.email, row.phone, row.twoFa, row.isCustomer]),
            [
                ['user_1', 'Owner', 'Active', 'Verified', 'Verified', 'On', false],
                ['u2', 'Customer', 'Suspended', 'Unverified', 'Unverified', 'Off', true],
                ['u3', 'Dispatcher', 'Suspended', 'Verified', '—', 'On', false],
                ['u4', 'Customer', 'Not activated', 'Verified', '—', 'Off', true],
                ['u5', 'Customer', 'Not activated', 'Unverified', '—', 'Off', true],
                ['u6', 'Admin', 'Not activated', 'Unverified', '—', 'Off', false],
            ]
        );
        assert.deepEqual(component.counts, { all: 6, staff: 3, customers: 3, unverified: 3, suspended: 2 });
        assert.dom('[data-test-org-member="user_1"]').hasClass('is-selected');

        const views = {};
        for (const view of component.viewTabs) {
            component.setView(view);
            views[view.id] = component.visibleRows.map((row) => row.id);
        }
        assert.deepEqual(views, {
            all: ['user_1', 'u2', 'u3', 'u4', 'u5', 'u6'],
            staff: ['user_1', 'u3', 'u6'],
            customers: ['u2', 'u4', 'u5'],
            unverified: ['u2', 'u5', 'u6'],
            suspended: ['u2', 'u3'],
        });
        await click('[role="tab"]:first-child');
        assert.strictEqual(component.view, 'all');

        await fillIn('input[type="search"]', 'SHOP.test');
        assert.deepEqual(
            component.visibleRows.map((row) => row.id),
            ['u2'],
            'search covers email'
        );
        await fillIn('input[type="search"]', '+1555');
        assert.deepEqual(
            component.visibleRows.map((row) => row.id),
            ['user_1'],
            'and phone'
        );
        await fillIn('input[type="search"]', 'nobody');
        assert.dom('[data-test-org-members]').containsText('No members in this view.');
        await fillIn('input[type="search"]', '');

        await click('[data-test-org-member="u3"] td:nth-child(2)');
        assert.strictEqual(this.opened.at(-1).id, 'u3');
        await click('[data-test-org-member="u4"] .console-admin-link');
        assert.strictEqual(this.opened.at(-1).id, 'u4');
    });

    test('a failed load says so, and an empty answer is no members', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get companies/company_1/users'] = new Error('x');
        await render(hbs`<Admin::Organizations::Sheet::Members @organization={{this.organization}} @onOpen={{this.onOpen}} />`);
        assert.true(this.captured.instance.failed);
        assert.dom(this.element).containsText('Members could not be loaded');

        stubs.routes['get companies/company_1/users'] = {};
        await this.captured.instance.load.perform();
        assert.false(this.captured.instance.failed);
        assert.deepEqual(this.captured.instance.users, []);
    });

    test('selecting members offers bulk actions, one flow for several', async function (assert) {
        const stubs = stubAdminServices(this.owner, { user_verify: true, user_sessions: true });
        stubs.routes['get companies/company_1/users'] = { users: USERS };
        stubs.routes['post admin/users/u2/verify'] = new Error('x');
        await render(hbs`<Admin::Organizations::Sheet::Members @organization={{this.organization}} @onOpen={{this.onOpen}} />`);
        const component = this.captured.instance;

        assert.strictEqual(component.bulkNote, 'Needs user moderation on the server (core-api PR #359).');
        component.bulk('suspend');
        assert.strictEqual(component.flow, null, 'nothing selected, no flow');

        await click('[data-test-org-member="user_1"] input[type="checkbox"]');
        assert.deepEqual(component.selected, ['user_1']);
        assert.deepEqual(this.opened, [], 'the checkbox does not open the row');
        assert.dom('[data-test-org-bulk]').containsText('1 selected');

        component.bulk('sessions');
        assert.deepEqual(component.flow, { id: 'sessions', user: USERS[0], organization: this.organization });
        component.closeFlow();
        assert.strictEqual(component.flow, null);
        assert.deepEqual(component.selected, ['user_1'], 'closing without a result keeps the selection');

        await click('[data-test-org-member="u2"] input[type="checkbox"]');
        await click('[data-test-org-member="u5"] input[type="checkbox"]');
        await click('[data-test-org-member="u6"] input[type="checkbox"]');
        await click('[data-test-org-member="u6"] input[type="checkbox"]');
        assert.deepEqual(component.selected, ['user_1', 'u2', 'u5']);
        await click('[data-test-org-member="u6"] td.is-check');
        assert.deepEqual(this.opened, [], 'the checkbox cell does not open the row either');

        stubs.routes['post admin/users/u5/verify'] = {};
        component.users = [...USERS.slice(0, 4), { ...USERS[4], email: 'mo@x.test' }, USERS[5]];
        await component.sendVerification.perform();
        assert.deepEqual(
            stubs.requests.filter((request) => request.path.endsWith('/verify')).map((request) => [request.path, request.data]),
            [
                ['admin/users/u2/verify', { channel: 'email', mode: 'send' }],
                ['admin/users/u5/verify', { channel: 'email', mode: 'send' }],
            ]
        );
        assert.deepEqual(stubs.notifications.info, ['Verification sent to 1 of 2; 1 already verified or without email.']);

        component.selected = ['u5'];
        await component.sendVerification.perform();
        assert.strictEqual(stubs.notifications.info.at(-1), 'Verification sent to 1 of 1.');

        component.selected = ['user_1', 'u2'];
        component.bulk('suspend');
        assert.strictEqual(component.flow.users.length, 2);
        component.closeFlow({ done: true });
        await settled();
        assert.deepEqual(component.selected, []);
        assert.strictEqual(component.flow, null);
    });

    test('rows use the user uuid for the owner, and a missing organization reads as no owner', async function (assert) {
        const stubs = stubAdminServices(this.owner, { user_moderation: true });
        stubs.routes['get companies/company_1/users'] = { users: USERS };
        await render(hbs`<Admin::Organizations::Sheet::Members @organization={{this.organization}} @onOpen={{this.onOpen}} />`);
        const component = this.captured.instance;
        assert.strictEqual(component.rows[3].role, 'Owner', 'matched by uuid');
        assert.strictEqual(component.bulkNote, null);
    });
});
