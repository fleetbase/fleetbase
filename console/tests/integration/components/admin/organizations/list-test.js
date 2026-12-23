import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, fillIn, settled, findAll } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import EmberObject from '@ember/object';
import { tracked } from '@glimmer/tracking';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminOrganizationsListComponent, { VIEWS } from '@fleetbase/console/components/admin/organizations/list';

class Controller {
    @tracked needs_attention = null;
    @tracked onboarding_completed = null;
    @tracked status = null;
    @tracked missing_owner = 1;
    @tracked inactive_status = 1;
    @tracked query = null;
    @tracked page = 1;
    @tracked org = null;
    @tracked orgTab = null;
    @tracked member = null;
}

function page(rows, meta) {
    const list = [...rows];
    list.meta = meta;
    return list;
}

const ORGS = [
    { public_id: 'company_1', name: 'Acme', status: 'active', owner_name: 'Olu', users_count: 3, country: 'US' },
    EmberObject.create({ public_id: 'company_2', name: 'Beta', status: 'suspended', owner: EmberObject.create({ name: 'Bea' }), users_count: 'x' }),
    { public_id: 'company_3', name: 'Cee', status: 'archived' },
];

module('Integration | Component | admin/organizations/list', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/organizations/list', AdminOrganizationsListComponent);
        this.controller = new Controller();
        this.queries = [];
        this.storeAnswer = (query) => ({ meta: { total: Object.keys(query).length } });
        const context = this;
        class StoreStub extends Service {
            query(type, query) {
                context.queries.push([type, query]);
                const answer = context.storeAnswer(query);
                return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
            }
        }
        this.owner.register('service:store', StoreStub);
        this.changed = 0;
        this.onChanged = () => this.changed++;
    });

    test('it counts each view and lists the page with status, owner and actions', async function (assert) {
        stubAdminServices(this.owner, {});
        this.organizations = page(ORGS, { total: 40, current_page: 1, last_page: 2 });
        await render(hbs`<Admin::Organizations::List @controller={{this.controller}} @organizations={{this.organizations}} @onChanged={{this.onChanged}} />`);
        const component = this.captured.instance;

        assert.deepEqual(
            this.queries.map(([type, query]) => [type, query]),
            VIEWS.map((view) => ['company', { view: 'admin', limit: 1, ...view.params }])
        );
        assert.deepEqual(component.counts, { all: 2, attention: 3, onboarding: 3, suspended: 3, archived: 3 });
        assert.deepEqual(
            component.rows.map((row) => [row.id, row.name, row.status.key, row.owner, row.users, row.country]),
            [
                ['company_1', 'Acme', 'active', 'Olu', 3, 'US'],
                ['company_2', 'Beta', 'suspended', 'Bea', 'x', undefined],
                ['company_3', 'Cee', 'archived', null, 0, undefined],
            ]
        );
        assert.true(component.rows[0].actions.some((item) => item.id === 'suspend'));
        assert.strictEqual(component.total, 40);
        assert.strictEqual(component.summary, '40 organizations · 3 users on this page · row menu, or open the sheet for every action');
        assert.strictEqual(component.view, 'all');
        assert.false(component.hasPrevious);
        assert.true(component.hasNext);

        await click(findAll('.console-admin-pager button')[1]);
        assert.strictEqual(this.controller.page, 2);
        assert.true(component.hasPrevious);
        await click(findAll('.console-admin-pager button')[0]);
        assert.strictEqual(this.controller.page, 1);
        this.controller.page = undefined;
        component.previousPage();
        assert.strictEqual(this.controller.page, 1);
        this.controller.page = undefined;
        component.nextPage();
        assert.strictEqual(this.controller.page, 2);
    });

    test('views set the controller filters and search sets the query', async function (assert) {
        stubAdminServices(this.owner, {});
        this.organizations = page([], undefined);
        await render(hbs`<Admin::Organizations::List @controller={{this.controller}} @organizations={{this.organizations}} />`);
        const component = this.captured.instance;

        assert.dom(this.element).containsText('No organizations here');
        assert.strictEqual(component.summary, '0 organizations · 0 users on this page · row menu, or open the sheet for every action');
        assert.false(component.hasNext, 'no meta, no next page');

        this.controller.page = 3;
        await click('[data-test-org-view="suspended"]');
        assert.deepEqual([this.controller.status, this.controller.missing_owner, this.controller.inactive_status, this.controller.page], ['suspended', null, null, 1]);
        assert.strictEqual(component.view, 'suspended');
        assert.dom('[data-test-org-view="suspended"]').hasClass('is-active');

        await click('[data-test-org-view="onboarding"]');
        assert.deepEqual([this.controller.status, this.controller.onboarding_completed], [null, false]);
        assert.strictEqual(component.view, 'onboarding');

        await click('[data-test-org-view="all"]');
        assert.strictEqual(component.view, 'all');

        await fillIn('input[type="search"]', 'acme');
        assert.strictEqual(this.controller.query, 'acme');
        await fillIn('input[type="search"]', '');
        assert.strictEqual(this.controller.query, null);
    });

    test('a count that fails is left out; one organization reads singular', async function (assert) {
        stubAdminServices(this.owner, {});
        this.storeAnswer = (query) => (query.status === 'archived' ? new Error('x') : query.status === 'suspended' ? [1, 2] : null);
        this.organizations = [ORGS[0]];
        await render(hbs`<Admin::Organizations::List @controller={{this.controller}} @organizations={{this.organizations}} />`);
        const component = this.captured.instance;

        assert.deepEqual(component.counts, { all: 0, attention: 0, onboarding: 0, suspended: 2, archived: null });
        assert.strictEqual(component.summary, '1 organization · 3 users on this page · row menu, or open the sheet for every action');
        assert.false(component.hasNext);

        this.set('organizations', page([ORGS[0]], {}));
        assert.false(component.hasNext, 'a meta without pages has one');
    });

    test('a row opens the sheet; the row menu runs a flow; closing refreshes after a change', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get companies/find/company_1'] = { uuid: 'org-uuid', public_id: 'company_1', name: 'Acme' };
        this.organizations = page(ORGS, { total: 3 });
        await render(hbs`<Admin::Organizations::List @controller={{this.controller}} @organizations={{this.organizations}} @onChanged={{this.onChanged}} />`);
        const component = this.captured.instance;
        const navigation = this.owner.lookup('service:admin-navigation');

        await click('[data-test-org-row="company_1"] td:nth-child(3)');
        assert.deepEqual([this.controller.org, this.controller.orgTab, this.controller.member], ['company_1', null, null]);
        assert.strictEqual(component.selected, 'company_1');
        assert.dom('[data-test-org-row="company_1"]').hasClass('is-selected');
        assert.dom('[data-test-org-sheet="company_1"]').exists();

        component.close();
        await settled();
        assert.deepEqual([this.controller.org, this.controller.orgTab, this.controller.member], [null, null, null]);
        assert.deepEqual(navigation.trail, []);

        await click('[data-test-org-row="company_2"] td.is-menu');
        assert.strictEqual(this.controller.org, null, 'nor does a click beside the menu in its cell');
        await click('[data-test-org-row="company_2"] [data-test-admin-menu-trigger]');
        assert.strictEqual(this.controller.org, null, 'the menu cell does not open the row');
        await click('[data-test-org-row="company_2"] [data-test-admin-menu-item="open"]');
        assert.strictEqual(this.controller.org, 'company_2', 'Open sheet opens it');
        this.controller.org = null;

        const row = component.rows[0];
        component.run(row, { id: 'archive', disabled: true });
        assert.strictEqual(component.flow, null, 'a disabled action does nothing');
        component.run(row, { id: 'suspend', isLegacy: true });
        assert.deepEqual(component.flow, { id: 'suspend', organization: ORGS[0], legacy: true });
        await settled();
        assert.dom('[data-test-admin-flow="suspend"]').exists();

        const counted = this.queries.length;
        component.closeFlow();
        assert.strictEqual(component.flow, null);
        assert.strictEqual(this.queries.length, counted, 'closed without a change: nothing reloads');
        component.closeFlow({ title: 'done' });
        await settled();
        assert.strictEqual(this.queries.length, counted + VIEWS.length, 'the counts reload');
        assert.strictEqual(this.changed, 1);

        component.open(row, 'members');
        assert.strictEqual(this.controller.orgTab, 'members');
    });

    test('without @onChanged or organizations it still works', async function (assert) {
        stubAdminServices(this.owner, {});
        await render(hbs`<Admin::Organizations::List @controller={{this.controller}} />`);
        const component = this.captured.instance;
        assert.deepEqual(component.rows, []);
        assert.strictEqual(component.total, 0);
        component.closeFlow({});
        assert.ok(true);

        await render(hbs`<Admin::Organizations::List @isLoading={{true}} />`);
        assert.strictEqual(this.captured.instance.view, 'all');
        assert.strictEqual(this.captured.instance.selected, null);
        assert.false(this.captured.instance.hasPrevious);
    });
});
