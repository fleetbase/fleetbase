import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, fillIn } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminOrganizationsSheetSettingsComponent from '@fleetbase/console/components/admin/organizations/sheet/settings';

module('Integration | Component | admin/organizations/sheet/settings', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/organizations/sheet/settings', AdminOrganizationsSheetSettingsComponent);
        this.organization = { uuid: 'org-uuid', name: 'Acme', country: 'US', timezone: 'UTC', currency: 'USD', options: { two_factor_enforced: true } };
        this.runs = [];
        this.saved = 0;
        this.onRun = (item) => this.runs.push(item);
        this.onSaved = () => this.saved++;
    });

    test('it edits the identity and sign-in policy, and saves the changes only', async function (assert) {
        const stubs = stubAdminServices(this.owner, { org_update: true, org_archive: true });
        await render(hbs`<Admin::Organizations::Sheet::Settings @organization={{this.organization}} @onRun={{this.onRun}} @onSaved={{this.onSaved}} />`);

        const component = this.captured.instance;
        assert.deepEqual(component.values, { name: 'Acme', country: 'US', timezone: 'UTC', currency: 'USD', two_fa_enforced: true });
        assert.false(component.isDirty);

        await fillIn('#org-settings-name', 'Acme Ltd');
        await fillIn('[aria-label="Currency"]', 'EUR');
        component.toggleTwoFa(false);
        assert.deepEqual(component.values, { name: 'Acme Ltd', country: 'US', timezone: 'UTC', currency: 'EUR', two_fa_enforced: false });
        assert.true(component.isDirty);

        await component.save.perform();
        assert.deepEqual(stubs.requests.at(-1), {
            method: 'patch',
            path: 'admin/organizations/org-uuid',
            data: { name: 'Acme Ltd', currency: 'EUR', two_fa_enforced: false },
            options: undefined,
        });
        assert.deepEqual(stubs.notifications.success, ['Organization saved.']);
        assert.strictEqual(this.saved, 1);
        assert.false(component.isDirty);

        component.set('country', { target: { value: 'GB' } });
        stubs.routes['patch admin/organizations/org-uuid'] = new Error('invalid');
        await component.save.perform();
        assert.deepEqual(stubs.notifications.serverError, ['invalid']);
        assert.true(component.isDirty, 'a failed save keeps the draft');
        component.discard();
        assert.false(component.isDirty);

        await click('.is-danger button');
        assert.deepEqual(this.runs.at(-1), { id: 'transfer', disabled: false });
    });

    test('without the capability the fields are read-only; the policy falls back', async function (assert) {
        stubAdminServices(this.owner, {});
        this.organization = { uuid: 'o', two_fa_enforced: 1 };
        await render(hbs`<Admin::Organizations::Sheet::Settings @organization={{this.organization}} @onRun={{this.onRun}} />`);

        const component = this.captured.instance;
        assert.false(component.canEdit);
        assert.dom('#org-settings-name').isDisabled();
        assert.true(component.values.two_fa_enforced);
        assert.dom(this.element).containsText('Editing another organization needs core-api PR B.');

        await component.save.perform();
        assert.ok(true, 'saving without @onSaved does not throw');

        this.set('organization', undefined);
        assert.deepEqual(component.values, { name: undefined, country: undefined, timezone: undefined, currency: undefined, two_fa_enforced: false });
    });
});
