import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminUsersSheetComponent, { USER_TABS, day, mask } from '@fleetbase/console/components/admin/users/sheet';

const USER = { uuid: 'uu1', id: 'u1', public_id: 'user_1', name: 'Ada', email: 'ada@acme.test', phone: '+1555', status: 'active', role_name: 'Dispatcher' };

module('Integration | Component | admin/users/sheet', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/users/sheet', AdminUsersSheetComponent);
        this.changed = 0;
        this.onChanged = () => this.changed++;
    });

    test('day and mask', function (assert) {
        assert.strictEqual(day(null), null);
        assert.strictEqual(day(new Date(2026, 0, 2)), '2 Jan 2026');
        assert.strictEqual(day('2026-01-03T12:00:00'), '3 Jan 2026');
        assert.strictEqual(day('nope'), null);
        assert.strictEqual(mask('ada@acme.test'), 'a***@acme.test');
        assert.strictEqual(mask('a***@acme.test'), 'a***@acme.test', 'already masked');
        assert.strictEqual(mask('no-domain'), 'no-domain');
        assert.strictEqual(mask(undefined), null);
    });

    test('with the users directory it reads the person and shows their tabs', async function (assert) {
        const stubs = stubAdminServices(this.owner, { user_directory: true, user_activity: true, user_sessions: true });
        stubs.routes['get admin/users/user_1'] = { user: USER };
        await render(hbs`<Admin::Users::Sheet @id="user_1" @onChanged={{this.onChanged}} />`);
        const component = this.captured.instance;

        assert.strictEqual(component.user, USER);
        assert.false(component.failed);
        assert.strictEqual(component.meta, 'a***@acme.test · +1555 · Dispatcher');
        assert.false(component.isAdmin);
        assert.false(component.twoFa);
        assert.strictEqual(component.status.key, 'active');
        assert.deepEqual(
            component.tabs.map((tab) => tab.isActive),
            [true, false, false, false]
        );
        assert.false(component.moderationActions.some((item) => item.id === 'impersonate'));
        assert.strictEqual(component.impersonateAction.id, 'impersonate');
        assert.dom('[data-test-user-profile]').exists();

        for (const tab of USER_TABS.slice(1)) {
            await click(`[data-test-user-tab="${tab.id}"]`);
            assert.strictEqual(component.tab, tab.id);
        }
        assert.dom('[data-test-user-activity]').exists();

        assert.strictEqual(component.context.user, USER);
        component.context.reload();
        await settled();
        assert.strictEqual(stubs.requests.filter((request) => request.path === 'admin/users/user_1').length, 2);
    });

    test('without the directory it finds the person among the organization’s members', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        this.organization = { public_id: 'company_1', name: 'Acme', owner_uuid: 'uu1' };
        stubs.routes['get companies/company_1/users'] = { users: [{ id: 'other' }, USER] };
        await render(hbs`<Admin::Users::Sheet @id="uu1" @organization={{this.organization}} @stackIndex={{1}} @stackSize={{2}} />`);
        const component = this.captured.instance;

        assert.strictEqual(stubs.requests[0].path, 'companies/company_1/users');
        assert.deepEqual(stubs.requests[0].data, { limit: 500, paginate: 1 });
        assert.strictEqual(component.user, USER);
        assert.strictEqual(component.role, 'Owner');
        assert.dom(this.element).containsText('Acme / Members');

        this.set('organization', { public_id: 'company_1', owner_uuid: 'u1' });
        assert.strictEqual(component.role, 'Owner', 'matched by id too');

        stubs.routes['get companies/company_1/users'] = { users: [] };
        await component.load.perform();
        assert.strictEqual(component.user, null);
        assert.true(component.failed, 'not among the members');

        stubs.routes['get companies/company_1/users'] = {};
        await component.load.perform();
        assert.true(component.failed, 'an answer without users');

        stubs.routes['get companies/company_1/users'] = new Error('x');
        await component.load.perform();
        assert.true(component.failed);
        await settled();
        assert.dom(this.element).containsText('This person could not be loaded');
    });

    test('while the person loads nothing is known yet', async function (assert) {
        const stubs = stubAdminServices(this.owner, { user_directory: true });
        let finish;
        stubs.routes['get admin/users/user_1'] = () => new Promise((resolve) => (finish = resolve));
        await render(hbs`<Admin::Users::Sheet @id="user_1" />`);
        const component = this.captured.instance;
        assert.deepEqual([component.user, component.failed, component.flow], [null, false, null]);
        finish({ user: USER });
        await component.load.last;
        assert.strictEqual(component.user, USER);
    });

    test('a directory miss falls back to the members; with neither it fails', async function (assert) {
        const stubs = stubAdminServices(this.owner, { user_directory: true });
        stubs.routes['get admin/users/user_1'] = new Error('404');
        await render(hbs`<Admin::Users::Sheet @id="user_1" />`);
        const component = this.captured.instance;

        assert.true(component.failed, 'no organization to fall back to');
        assert.strictEqual(component.user, null);
        assert.strictEqual(component.meta, '');
        assert.strictEqual(component.role, null);
        assert.strictEqual(component.suspendedLine, 'Suspended · sign-in is blocked in every organization');
    });

    test('the role, and a suspension with who and why', async function (assert) {
        const stubs = stubAdminServices(this.owner, { user_directory: true });
        stubs.routes['get admin/users/user_1'] = { user: { ...USER, status: 'suspended', suspension: { at: '2026-12-17T12:00:00', by: { name: 'Ron' }, reason: 'Abuse: fake orders' } } };
        await render(hbs`<Admin::Users::Sheet @id="user_1" />`);
        const component = this.captured.instance;

        assert.strictEqual(component.suspendedLine, 'Suspended 17 Dec by Ron · Abuse: fake orders · sign-in is blocked in every organization');
        assert.dom('[data-test-user-suspended]').exists();

        component.user = { name: 'Ada', status: 'suspended', suspended_at: '2026-12-18T12:00:00', suspension: { by: 'cli' }, status_reason: 'Spam' };
        assert.strictEqual(component.suspendedLine, 'Suspended 18 Dec by cli · Spam · sign-in is blocked in every organization');

        component.user = { name: 'Ada', role: { name: 'Driver' } };
        assert.strictEqual(component.role, 'Driver');
        component.user = { name: 'Ada', is_admin: true };
        assert.strictEqual(component.role, 'Admin');
        component.user = { name: 'Ada' };
        assert.strictEqual(component.role, null);
    });

    test('an action opens its flow; closing after a change reloads', async function (assert) {
        const stubs = stubAdminServices(this.owner, { user_directory: true });
        stubs.routes['get admin/users/user_1'] = { user: USER };
        this.organization = { public_id: 'company_1' };
        await render(hbs`<Admin::Users::Sheet @id="user_1" @organization={{this.organization}} @onChanged={{this.onChanged}} />`);
        const component = this.captured.instance;

        component.run({ id: 'suspend', disabled: true });
        assert.strictEqual(component.flow, null);
        component.run({ id: 'sessions', isLegacy: false, session: { id: 's1' } });
        assert.deepEqual(component.flow, { id: 'sessions', user: USER, organization: this.organization, legacy: false, session: { id: 's1' } });
        component.run({ id: 'impersonate', isLegacy: true });
        assert.strictEqual(component.flow.session, null);
        await settled();
        assert.dom('[data-test-admin-flow="impersonate"]').exists();

        component.closeFlow();
        assert.strictEqual(this.changed, 0);
        component.closeFlow({ title: 'done' });
        await settled();
        assert.strictEqual(this.changed, 1);
        assert.strictEqual(stubs.requests.filter((request) => request.path === 'admin/users/user_1').length, 2);

        await render(hbs`<Admin::Users::Sheet @id="user_1" />`);
        this.captured.instance.closeFlow({});
        assert.ok(true, 'without @onChanged a change closes quietly');
    });
});
