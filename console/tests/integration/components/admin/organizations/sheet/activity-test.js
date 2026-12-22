import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminOrganizationsSheetActivityComponent from '@fleetbase/console/components/admin/organizations/sheet/activity';

module('Integration | Component | admin/organizations/sheet/activity', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/organizations/sheet/activity', AdminOrganizationsSheetActivityComponent);
        this.organization = { uuid: 'org-uuid', name: 'Acme' };
        this.transitions = [];
        const context = this;
        this.patchRouter = () =>
            Object.defineProperty(this.captured.instance, 'router', {
                configurable: true,
                value: { transitionTo: (...args) => context.transitions.push(args) },
            });
    });

    test('it lists admin actions on the organization; a row opens its entry', async function (assert) {
        const stubs = stubAdminServices(this.owner, { audit_log: true });
        stubs.routes['get admin/audit-logs'] = {
            audit_logs: [
                {
                    id: 1,
                    action: 'organization.suspended',
                    created_at: '2026-12-02T03:28:00Z',
                    admin: { name: 'Ron' },
                    reason: 'Fraud',
                    before: { status: 'active' },
                    after: { status: 'suspended' },
                },
                { id: 2, title: 'Limits changed', admin_name: 'Ada' },
            ],
        };
        await render(hbs`<Admin::Organizations::Sheet::Activity @organization={{this.organization}} />`);
        this.patchRouter();

        const component = this.captured.instance;
        assert.deepEqual(stubs.requests.at(-1).data, { company: 'org-uuid', limit: 25 });
        assert.deepEqual(
            component.rows.map((row) => [row.id, row.who, row.action, row.reason]),
            [
                [1, 'Ron', 'Organization suspended', 'Fraud'],
                [2, 'Ada', 'Limits changed', '—'],
            ]
        );

        await click('[data-test-org-audit] tbody tr:first-child td:nth-child(2)');
        assert.strictEqual(component.selected.id, 1);
        assert.deepEqual(component.selectedChanges, [{ field: 'status', before: 'active', after: 'suspended' }]);
        assert.dom('[data-test-audit-sheet]').exists();
        component.close();
        assert.strictEqual(component.selected, null);

        await click('.console-admin-subhead-row button');
        assert.deepEqual(this.transitions, [['console.admin.virtual', 'maintenance', { queryParams: { view: 'audit-log' } }]]);
    });

    test('an empty or failed answer lists nothing; without the audit log it says why', async function (assert) {
        const stubs = stubAdminServices(this.owner, { audit_log: true });
        stubs.routes['get admin/audit-logs'] = null;
        await render(hbs`<Admin::Organizations::Sheet::Activity @organization={{this.organization}} />`);
        assert.deepEqual(this.captured.instance.entries, []);
        assert.dom('[data-test-org-audit]').containsText('No admin actions yet');

        stubs.routes['get admin/audit-logs'] = new Error('x');
        this.captured.instance.entries = [{ id: 9 }];
        await this.captured.instance.load.perform();
        assert.deepEqual(this.captured.instance.entries, []);

        stubs.capabilities.capabilities = {};
        const before = stubs.requests.length;
        await render(hbs`<Admin::Organizations::Sheet::Activity @organization={{this.organization}} />`);
        assert.strictEqual(stubs.requests.length, before, 'nothing is asked without the audit log');
        assert.dom('[data-test-org-audit]').doesNotExist();
        assert.dom(this.element).containsText('Admin actions are recorded once the audit log is on the server.');
    });
});
