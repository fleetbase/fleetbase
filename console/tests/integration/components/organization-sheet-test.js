import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import OrganizationSheetComponent from '@fleetbase/console/components/organization-sheet';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';

module('Integration | Component | organization-sheet', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'organization-sheet', OrganizationSheetComponent);
        this.organization = { name: 'Acme', description: 'Freight', phone: null, currency: 'SGD' };
        this.closed = 0;
        this.saves = [];
        this.answer = undefined;
        this.onClose = () => this.closed++;
        this.onSave = (organization) => {
            this.saves.push(organization);
            return this.answer;
        };
        this.submit = () => {
            let prevented = 0;
            const event = { preventDefault: () => prevented++ };
            return this.captured.instance.save.perform(event).then(() => prevented);
        };
    });

    test('saving hands the organization over and closes the sheet', async function (assert) {
        await render(hbs`<OrganizationSheet @title="Edit organization" @organization={{this.organization}} @onSave={{this.onSave}} @onClose={{this.onClose}} />`);

        assert.strictEqual(await this.submit(), 1, 'the form is not submitted to the page');
        assert.deepEqual(this.saves, [this.organization]);
        assert.strictEqual(this.closed, 1);
    });

    test('a save that answers false keeps the sheet open', async function (assert) {
        this.answer = Promise.resolve(false);
        await render(hbs`<OrganizationSheet @organization={{this.organization}} @onSave={{this.onSave}} @onClose={{this.onClose}} />`);

        await this.submit();
        assert.strictEqual(this.saves.length, 1);
        assert.strictEqual(this.closed, 0);
    });

    test('without @onSave nothing happens, and without @onClose a save still finishes', async function (assert) {
        await render(hbs`<OrganizationSheet @organization={{this.organization}} @onClose={{this.onClose}} />`);
        await this.submit();
        assert.strictEqual(this.closed, 0, 'nothing to save, so nothing closes');

        await render(hbs`<OrganizationSheet @organization={{this.organization}} @onSave={{this.onSave}} />`);
        await this.captured.instance.save.perform();
        assert.deepEqual(this.saves, [this.organization], 'saved without an event or an @onClose');
    });
});
