import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';

module('Unit | Route | console/account/organizations', function (hooks) {
    setupTest(hooks);

    test('model loads the current user organizations', async function (assert) {
        const route = this.owner.lookup('route:console/account/organizations');

        Object.defineProperty(route.currentUser, 'loadOrganizations', {
            configurable: true,
            value: () => Promise.resolve(['acme', 'globex']),
        });

        const asked = [];
        route.organizations.loadInvitations = (options) => asked.push(options);

        assert.deepEqual(await route.model(), ['acme', 'globex']);
        assert.deepEqual(asked, [{ fresh: true }], 'the invitations are asked for anew');
    });
});
