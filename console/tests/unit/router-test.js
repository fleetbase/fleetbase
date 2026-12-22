import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';

/**
 * Other tests stub the router or look route classes up directly, so a route that
 * exists as a file but is missing from router.map.js passes everything and only
 * fails in the browser. These assertions run against the real, generated map.
 */
module('Unit | Router', function (hooks) {
    setupTest(hooks);

    // The public router service only resolves names once the app has booted and
    // transitioned; asking the route map directly is the point of this test.
    /* eslint-disable ember/no-private-routing-service */
    function hasRoute(owner, name) {
        const router = owner.lookup('router:main');
        router.setupRouter();
        return router._routerMicrolib.hasRoute(name);
    }
    /* eslint-enable ember/no-private-routing-service */

    test('every route the sign-in flows transition to is mapped', function (assert) {
        ['auth.login', 'auth.oauth-callback', 'auth.two-fa', 'onboard', 'console.account.auth'].forEach((name) => {
            assert.true(hasRoute(this.owner, name), `${name} is in router.map.js`);
        });
    });

    test('every admin navigator item points at a mapped route', function (assert) {
        const controller = this.owner.lookup('controller:console/admin');
        const routes = controller.navigationItems.flatMap((item) => [item.route, ...(item.children ?? []).map((child) => child.route)]).filter(Boolean);

        assert.ok(routes.includes('console.admin.organizations'), 'the core route pages are in the navigator');
        routes.forEach((name) => {
            assert.true(hasRoute(this.owner, name), `${name} is in router.map.js`);
        });
        // Every other page (core panels such as Sign-in and 2FA, and extensions') opens through the virtual route.
        assert.true(hasRoute(this.owner, 'console.admin.virtual'), 'console.admin.virtual is in router.map.js');
    });

    test('a public page can carry more of its own path', function (assert) {
        // eslint-disable-next-line ember/no-private-routing-service
        const router = this.owner.lookup('router:main');
        router.setupRouter();
        // eslint-disable-next-line ember/no-private-routing-service
        const recognize = (url) => router._routerMicrolib.recognizer.recognize(url);

        const nested = recognize('/~/t/northwind/NOR1000000001US');
        assert.deepEqual(
            nested.slice(-2).map((handler) => handler.handler),
            ['virtual', 'virtual.path'],
            'the virtual route still renders a nested public path'
        );
        assert.strictEqual(nested[nested.length - 2].params.slug, 't');
        assert.strictEqual(nested[nested.length - 1].params.path, 'northwind/NOR1000000001US');

        const bare = recognize('/~/track');
        assert.strictEqual(bare[bare.length - 1].handler, 'virtual.index', 'a single segment is unchanged');
    });
});
