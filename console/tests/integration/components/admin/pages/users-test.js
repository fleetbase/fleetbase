import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminPagesUsersComponent from '@fleetbase/console/components/admin/pages/users';

module('Integration | Component | admin/pages/users', function (hooks) {
    setupRenderingTest(hooks);

    test('Grant admin… toggles picking a person in the list', async function (assert) {
        const captured = captureComponent(this.owner, 'admin/pages/users', AdminPagesUsersComponent);
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get admin/users'] = { users: [] };
        await render(hbs`<Admin::Pages::Users />`);

        assert.dom('[data-test-users-grant-admin]').doesNotExist();
        assert.dom(this.element).containsText('Users across organizations');

        stubs.capabilities.capabilities = { user_directory: true, user_admin_grant: true };
        await settled();
        assert.dom('[data-test-users-grant-admin]').containsText('Grant admin…');

        await click('[data-test-users-grant-admin]');
        assert.true(captured.instance.picking);
        assert.dom('[data-test-users-grant-admin]').containsText('Cancel');

        await click('[data-test-users-grant-admin]');
        assert.false(captured.instance.picking);

        captured.instance.togglePicking();
        captured.instance.stopPicking();
        assert.false(captured.instance.picking);
    });
});
