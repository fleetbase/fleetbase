import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';

module('Unit | Route | console/admin/virtual', function (hooks) {
    setupTest(hooks);

    test('the view query param refreshes the model', function (assert) {
        assert.true(this.owner.lookup('route:console/admin/virtual').queryParams.view.refreshModel);
    });

    test('model looks up the console:admin menu item for the slug and view', function (assert) {
        const route = this.owner.lookup('route:console/admin/virtual');
        const transition = { to: { queryParams: { view: 'config' } } };

        route.universe.getViewFromTransition = (t) => t.to.queryParams.view;

        let lookedUp;
        route.menuService.lookupMenuItem = (...args) => {
            lookedUp = args;
            return 'menu-item';
        };

        assert.strictEqual(route.model({ slug: 'reports' }, transition), 'menu-item');
        assert.deepEqual(lookedUp, ['console:admin', 'reports', 'config']);
    });

    test('a page no admin panel registers is a 404 for the error state, not a blank page', function (assert) {
        const route = this.owner.lookup('route:console/admin/virtual');
        route.universe.getViewFromTransition = (t) => t.to.queryParams.view ?? null;
        route.menuService.lookupMenuItem = () => null;

        assert.throws(
            () => route.model({ slug: 'registry-config' }, { to: { queryParams: {} } }),
            (error) => error.status === 404 && error.message === 'No admin page "registry-config"'
        );
        assert.throws(
            () => route.model({ slug: 'extension-registry' }, { to: { queryParams: { view: 'nope' } } }),
            (error) => error.status === 404 && error.message === 'No admin page "extension-registry?view=nope"'
        );
    });
});
