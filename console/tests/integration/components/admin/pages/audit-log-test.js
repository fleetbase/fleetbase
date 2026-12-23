import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';

module('Integration | Component | admin/pages/audit-log', function (hooks) {
    setupRenderingTest(hooks);

    test('the log fills the page once the server records it', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        await render(hbs`<Admin::Pages::AuditLog />`);

        assert.dom('[data-test-admin-page-body]').doesNotHaveClass('is-flush');
        assert.dom(this.element).containsText('Nothing is recorded yet');

        stubs.capabilities.capabilities = { audit_log: true };
        await settled();
        assert.dom('[data-test-admin-page-body]').hasClass('is-flush');
        assert.dom(this.element).doesNotContainText('Nothing is recorded yet');
    });
});
