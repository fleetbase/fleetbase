import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { tracked } from '@glimmer/tracking';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminOrganizationsSheetComponent, { TABS } from '@fleetbase/console/components/admin/organizations/sheet';

class Controller {
    @tracked orgTab = null;
    @tracked member = null;
}

const ORG = {
    uuid: 'org-uuid',
    public_id: 'company_1',
    name: 'Acme',
    users_count: 4,
    country: 'US',
    timezone: 'UTC',
    currency: 'USD',
    created_at: new Date(2026, 10, 4),
    status: 'active',
    owner: { name: 'Olu', email: 'olu@acme.test' },
};

module('Integration | Component | admin/organizations/sheet', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/organizations/sheet', AdminOrganizationsSheetComponent);
        this.controller = new Controller();
        this.changed = 0;
        this.onChanged = () => this.changed++;
        this.closed = 0;
        this.onClose = () => this.closed++;
        this.menuItems = [];
        const menu = this.owner.lookup('service:universe/menu-service');
        this.originalGetMenuItems = menu.getMenuItems;
        menu.getMenuItems = (registry) => (registry === 'console:admin:organization:tabs' ? this.menuItems : this.originalGetMenuItems.call(menu, registry));
        this.menu = menu;
    });

    hooks.afterEach(function () {
        this.menu.getMenuItems = this.originalGetMenuItems;
    });

    test('it loads the organization and its usage, names the trail and shows the overview', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get companies/find/company_1'] = ORG;
        stubs.routes['get companies/org-uuid/usage'] = { usage: { users_count: 6 } };
        await render(hbs`<Admin::Organizations::Sheet @id="company_1" @controller={{this.controller}} @onClose={{this.onClose}} @onChanged={{this.onChanged}} />`);
        const component = this.captured.instance;

        assert.deepEqual(stubs.requests[0].options, { normalizeToEmberData: true, normalizeModelType: 'company' });
        assert.strictEqual(component.organization, ORG);
        assert.deepEqual(component.usage, { users_count: 6 });
        assert.deepEqual(this.owner.lookup('service:admin-navigation').trail, 'Acme');
        assert.strictEqual(component.meta, 'company_1 · created 4 Nov 2026 · US · UTC · USD');
        assert.strictEqual(component.tab, 'overview');
        assert.deepEqual(
            component.tabs.map((tab) => [tab.id, tab.count, tab.isActive]),
            TABS.map((tab) => [tab.id, tab.id === 'members' ? 6 : undefined, tab.id === 'overview'])
        );
        assert.strictEqual(component.currentRegisteredTab, null);
        assert.strictEqual(component.status.key, 'active');
        assert.false(
            component.moderationActions.some((item) => item.id === 'impersonate' || item.id === 'open'),
            'the sheet menu leaves out open and impersonate'
        );
        assert.strictEqual(component.impersonateAction.id, 'impersonate');
        assert.dom('[data-test-org-figures]').exists();

        assert.strictEqual(component.context.organization, ORG);
        component.context.reload();
        await settled();
        assert.strictEqual(stubs.requests.filter((request) => request.path === 'companies/find/company_1').length, 2, 'the context reloads the sheet');
    });

    test('tabs switch through the controller, and extensions add their own', async function (assert) {
        const stubs = stubAdminServices(this.owner, { audit_log: false });
        stubs.routes['get companies/find/company_1'] = { ...ORG, created_at: 'not a date' };
        stubs.routes['get companies/org-uuid/usage'] = new Error('x');
        this.menuItems = [{ slug: 'billing', title: 'Billing', component: 'billing/org-tab' }, { slug: 'nothing' }, null];
        await render(hbs`<Admin::Organizations::Sheet @id="company_1" @controller={{this.controller}} @onClose={{this.onClose}} />`);
        const component = this.captured.instance;

        assert.strictEqual(component.usage, null, 'usage that fails is left out');
        assert.strictEqual(component.meta, 'company_1 · US · UTC · USD', 'a created date that is not a date is left out');
        assert.deepEqual(component.tabs.at(-1), { id: 'ext:billing', label: 'Billing', registered: this.menuItems[0], count: undefined, isActive: false });
        assert.strictEqual(component.tabs.find((tab) => tab.id === 'members').count, 4, 'members count from the organization without usage');

        for (const id of ['members', 'limits', 'extensions', 'activity', 'settings']) {
            await click(`[data-test-org-tab="${id}"]`);
            assert.strictEqual(this.controller.orgTab, id);
            assert.strictEqual(component.tab, id);
        }
        await click('[data-test-org-tab="overview"]');
        assert.strictEqual(this.controller.orgTab, null, 'Overview is the default, so it clears the param');

        this.controller.orgTab = 'ext:billing';
        assert.strictEqual(component.currentRegisteredTab, this.menuItems[0]);

        this.menuItems = undefined;
        assert.strictEqual(component.tabs.length, TABS.length, 'no registered tabs');
    });

    test('a member opens their sheet on top and closes back to the organization', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get companies/find/company_1'] = ORG;
        await render(hbs`<Admin::Organizations::Sheet @id="company_1" @controller={{this.controller}} @onClose={{this.onClose}} />`);
        const component = this.captured.instance;

        assert.strictEqual(component.usage, undefined, 'an answer without usage');
        assert.strictEqual(component.memberId, null);
        component.openMember({ public_id: 'user_1', id: 'u1' });
        assert.strictEqual(this.controller.member, 'user_1');
        component.openMember({ id: 'u2' });
        assert.strictEqual(component.memberId, 'u2');
        component.openMember(null);
        assert.strictEqual(this.controller.member, null);
        component.openMember({ id: 'u2' });
        component.closeMember();
        assert.strictEqual(this.controller.member, null);
    });

    test('an action opens its flow; closing after a change reloads and tells the list', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get companies/find/company_1'] = ORG;
        await render(hbs`<Admin::Organizations::Sheet @id="company_1" @controller={{this.controller}} @onClose={{this.onClose}} @onChanged={{this.onChanged}} />`);
        const component = this.captured.instance;

        component.run({ id: 'archive', disabled: true });
        assert.strictEqual(component.flow, null);
        await click('[data-test-org-impersonate]');
        assert.deepEqual(component.flow, { id: 'impersonate', organization: ORG, legacy: true });
        assert.dom('[data-test-admin-flow="impersonate"]').exists();

        component.closeFlow();
        assert.strictEqual(component.flow, null);
        assert.strictEqual(this.changed, 0);

        const loads = stubs.requests.filter((request) => request.path === 'companies/find/company_1').length;
        component.closeFlow({ title: 'done' });
        await settled();
        assert.strictEqual(stubs.requests.filter((request) => request.path === 'companies/find/company_1').length, loads + 1);
        assert.strictEqual(this.changed, 1);
    });

    test('an organization that cannot be loaded says so', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get companies/find/company_9'] = new Error('404');
        await render(hbs`<Admin::Organizations::Sheet @id="company_9" @onClose={{this.onClose}} />`);
        const component = this.captured.instance;

        assert.true(component.failed);
        assert.strictEqual(component.meta, null);
        assert.strictEqual(component.tab, 'overview', 'no controller, the overview');
        assert.strictEqual(component.memberId, null);
        assert.dom(this.element).containsText('This organization could not be loaded');
        assert.strictEqual(stubs.requests.length, 1, 'no usage without an organization');

        assert.strictEqual(component.tabs.find((tab) => tab.id === 'members').count, undefined, 'no organization, no count');

        component.closeFlow({});
        assert.ok(true, 'closing a flow without @onChanged does not throw');

        stubs.routes['get companies/find/company_9'] = null;
        await component.load.perform();
        assert.false(component.failed);
        assert.strictEqual(component.organization, null);
        assert.strictEqual(component.usage, null, 'no organization, no usage');
        assert.deepEqual(this.owner.lookup('service:admin-navigation').trail, []);
    });
});
