import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminUsersSheetActivityComponent from '@fleetbase/console/components/admin/users/sheet/activity';

module('Integration | Component | admin/users/sheet/activity', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/users/sheet/activity', AdminUsersSheetActivityComponent);
    });

    test('it lists the trail and filters it by type', async function (assert) {
        const stubs = stubAdminServices(this.owner, { user_activity: true });
        stubs.routes['get admin/users/uu1/activity'] = (query) => ({ events: query.type === 'all' ? [{ id: 1, title: 'Signed in' }] : [] });
        this.user = { uuid: 'uu1', id: 'u1' };
        await render(hbs`<Admin::Users::Sheet::Activity @user={{this.user}} />`);
        const component = this.captured.instance;

        assert.deepEqual(component.events, [{ id: 1, title: 'Signed in' }]);
        assert.deepEqual(
            component.filterTabs.map((filter) => filter.isActive),
            [true, false, false, false]
        );

        component.setType({ id: 'security' });
        await component.load.last;
        assert.deepEqual(stubs.requests.at(-1).data, { type: 'security' });
        assert.deepEqual(component.events, []);
        assert.strictEqual(component.filterTabs.find((filter) => filter.isActive).id, 'security');

        stubs.routes['get admin/users/uu1/activity'] = {};
        await component.load.perform();
        assert.deepEqual(component.events, [], 'an answer without events');
        stubs.routes['get admin/users/uu1/activity'] = new Error('x');
        component.events = [{}];
        await component.load.perform();
        assert.deepEqual(component.events, []);
    });

    test('without the capability nothing is asked, and a user without uuid is asked by id', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        this.user = { id: 'u1' };
        await render(hbs`<Admin::Users::Sheet::Activity @user={{this.user}} />`);
        assert.strictEqual(stubs.requests.length, 0);
        assert.deepEqual(this.captured.instance.events, []);

        await this.captured.instance.load.perform();
        assert.strictEqual(stubs.requests.at(-1).path, 'admin/users/u1/activity');
    });
});
