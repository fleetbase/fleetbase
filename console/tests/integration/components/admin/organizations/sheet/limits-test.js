import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminOrganizationsSheetLimitsComponent from '@fleetbase/console/components/admin/organizations/sheet/limits';

module('Integration | Component | admin/organizations/sheet/limits', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/organizations/sheet/limits', AdminOrganizationsSheetLimitsComponent);
        this.organization = { uuid: 'org-uuid' };
        this.runs = [];
        this.onRun = (item) => this.runs.push(item);
    });

    test('before the limit registry it shows the known limits with their usage', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        this.usage = { users_count: 4 };
        await render(hbs`<Admin::Organizations::Sheet::Limits @organization={{this.organization}} @usage={{this.usage}} @onRun={{this.onRun}} />`);

        const component = this.captured.instance;
        assert.strictEqual(stubs.requests.length, 0);
        assert.false(component.canEdit);
        assert.deepEqual(
            component.rows.map((row) => [row.key, row.used, row.limit, row.source]),
            [
                ['users', 4, '—', '—'],
                ['drivers', '—', '—', '—'],
                ['api_requests_per_minute', '—', '—', '—'],
                ['sms_per_day', '—', '—', '—'],
            ]
        );
        assert.dom(this.element).containsText('Limits and their sources come with the limit registry.');

        this.set('usage', undefined);
        assert.strictEqual(component.rows[0].used, '—');
    });

    test('with the registry it lists each limit and its source, and Edit opens the flow', async function (assert) {
        const stubs = stubAdminServices(this.owner, { org_limits: true });
        stubs.routes['get admin/organizations/org-uuid/limits'] = {
            limits: [
                { key: 'users', title: 'Users', usage: 3, limit: 10, source: 'override' },
                { key: 'drivers', title: 'Drivers', used: 2, default: 5, source: 'default' },
                { key: 'sms', title: 'SMS', source: 'plan' },
                { key: 'x', title: 'X', source: '' },
                { key: 'y', title: 'Y', source: 7 },
            ],
        };
        await render(hbs`<Admin::Organizations::Sheet::Limits @organization={{this.organization}} @onRun={{this.onRun}} />`);

        const component = this.captured.instance;
        assert.deepEqual(
            component.rows.map((row) => [row.key, row.used, row.limit, row.source, row.isOverride]),
            [
                ['users', 3, 10, 'Override', true],
                ['drivers', 2, 5, 'Default', false],
                ['sms', '—', 'No limit', 'Plan', false],
                ['x', '—', 'No limit', '—', false],
                ['y', '—', 'No limit', '—', false],
            ]
        );
        await click('.console-admin-subhead-row button');
        assert.deepEqual(this.runs, [{ id: 'limits', disabled: false }]);

        stubs.routes['get admin/organizations/org-uuid/limits'] = {};
        await component.load.perform();
        assert.strictEqual(component.limits, null, 'no limits in the answer');
        stubs.routes['get admin/organizations/org-uuid/limits'] = new Error('x');
        component.limits = [];
        await component.load.perform();
        assert.strictEqual(component.limits, null);
    });
});
