import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminUsersSheetProfileComponent from '@fleetbase/console/components/admin/users/sheet/profile';

module('Integration | Component | admin/users/sheet/profile', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/users/sheet/profile', AdminUsersSheetProfileComponent);
        this.runs = [];
        this.onRun = (item) => this.runs.push(item);
    });

    test('it lists who the person is', async function (assert) {
        stubAdminServices(this.owner, { user_moderation: true, impersonation: true });
        this.user = { name: 'Ada', type: 'customer', email: 'ada@x.test', phone: '+1555', created_at: '2026-01-02T12:00:00', email_verified_at: '2026-01-03T12:00:00' };
        this.status = { key: 'active', label: 'Active' };
        await render(hbs`<Admin::Users::Sheet::Profile @user={{this.user}} @status={{this.status}} @isAdmin={{true}} @onRun={{this.onRun}} />`);
        const component = this.captured.instance;

        assert.deepEqual(
            component.facts.map((fact) => fact.value),
            ['Ada', 'Customer', 'Active', 'a***@x.test', '+1555', '2 Jan 2026', '3 Jan 2026', 'No', 'Yes']
        );
        assert.true(component.canModerate);
        assert.false(component.impersonateIsLegacy);

        const buttons = this.element.querySelectorAll('button');
        for (const button of buttons) {
            await click(button);
        }
        assert.deepEqual(
            this.runs.map((item) => item.id),
            ['suspend', 'impersonate']
        );
        assert.false(this.runs[1].isLegacy);

        this.set('user', { type: 'admin', phone: '+1', phone_verified_at: '2026-01-04T12:00:00' });
        assert.deepEqual(component.facts.map((fact) => fact.value).slice(1, 2), ['Admin']);
        assert.strictEqual(component.facts[7].value, '4 Jan 2026');
    });

    test('a sparse user reads as dashes; without capabilities impersonation is legacy', async function (assert) {
        stubAdminServices(this.owner, {});
        await render(hbs`<Admin::Users::Sheet::Profile @onRun={{this.onRun}} />`);
        const component = this.captured.instance;
        assert.deepEqual(
            component.facts.map((fact) => fact.value),
            ['—', 'User (staff)', '—', '—', '—', '—', 'No', '—', 'No']
        );
        assert.false(component.canModerate);
        assert.true(component.impersonateIsLegacy);

        this.set('status', { key: 'suspended', label: 'Suspended' });
        await render(hbs`<Admin::Users::Sheet::Profile @status={{this.status}} @onRun={{this.onRun}} />`);
        assert.dom(this.element).containsText('Unsuspend', 'a suspended person is offered unsuspend');
    });
});
