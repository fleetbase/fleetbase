import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | admin/pending', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.capabilities = this.owner.lookup('service:admin-capabilities');
    });

    test('the description is followed by what the server still needs', async function (assert) {
        this.capabilities.capabilities = {};
        await render(hbs`<Admin::Pending @feature="health" @title="Health" @description="Live checks." />`);

        assert.dom('[data-test-admin-pending="health"]').exists();
        assert.dom('[data-test-admin-pending="health"]').containsText('Live checks. Needs live health checks on the server (core-api PR #360).');
    });

    test('once the server has the feature only the description is left', async function (assert) {
        this.capabilities.capabilities = { health: true };
        await render(hbs`<Admin::Pending @feature="health" @title="Health" @description="Live checks." />`);

        assert.dom('[data-test-admin-pending="health"]').containsText('Live checks.');
        assert.dom('[data-test-admin-pending="health"]').doesNotContainText('Needs');
    });

    test('without a description it shows only the note', async function (assert) {
        this.capabilities.capabilities = {};
        await render(hbs`<Admin::Pending @feature="unknown_feature" @title="Something" />`);

        assert.dom('[data-test-admin-pending="unknown_feature"]').containsText('Not available on this server yet.');
    });
});
