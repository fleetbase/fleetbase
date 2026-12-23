import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import Service from '@ember/service';
import adminFile from '@fleetbase/console/utils/admin-file';

module('Unit | Route | console/admin', function (hooks) {
    setupTest(hooks);

    test('beforeModel bounces non-admins back to the console with an error', async function (assert) {
        class NotificationsStub extends Service {
            errors = [];
            error(message) {
                this.errors.push(message);
            }
        }
        this.owner.register('service:notifications', NotificationsStub);

        const route = this.owner.lookup('route:console/admin');

        // isAdmin is @alias('userSnapshot.is_admin') — set the backing tracked property.
        route.currentUser.userSnapshot = { is_admin: false };

        let transitionedTo;
        Object.defineProperty(route.router, 'transitionTo', {
            configurable: true,
            value: (routeName) => {
                transitionedTo = routeName;
                return Promise.resolve();
            },
        });

        await route.beforeModel();

        assert.strictEqual(transitionedTo, 'console');
        assert.deepEqual(route.notifications.errors, ['You do not have authorization to access admin!']);
    });

    test('beforeModel lets admins through', async function (assert) {
        const route = this.owner.lookup('route:console/admin');
        route.currentUser.userSnapshot = { is_admin: true };

        Object.defineProperty(route.router, 'transitionTo', {
            configurable: true,
            value: () => {
                throw new Error('admins should not be redirected');
            },
        });

        assert.strictEqual(await route.beforeModel(), undefined);
    });

    test('when its file cannot be downloaded the page before stays, with a way to try again, then to reload', async function (assert) {
        const notices = [];
        this.owner.register(
            'service:notifications',
            class extends Service {
                warning(message, options) {
                    notices.push({ message, ...options });
                    return notices.at(-1);
                }
                removeNotification() {}
            }
        );
        const route = this.owner.lookup('route:console/admin');
        route.currentUser.userSnapshot = { is_admin: true };
        let wentHome = 0;
        Object.defineProperty(route.router, 'transitionTo', { configurable: true, value: () => (wentHome += 1) });
        const transition = { from: {}, aborted: 0, retried: 0, abort: () => (transition.aborted += 1), retry: () => (transition.retried += 1) };
        let opened = 0;
        route.openAnew = () => (opened += 1);

        const { load, failures } = adminFile;
        adminFile.load = async () => {
            adminFile.failures += 1;
            return null;
        };
        try {
            adminFile.failures = 0;
            await route.beforeModel(transition);
            assert.strictEqual(transition.aborted, 1);
            assert.strictEqual(wentHome, 0, 'the page before is still there');
            notices[0].onClick();
            assert.strictEqual(transition.retried, 1);

            transition.from = null;
            await route.beforeModel(transition);
            assert.strictEqual(wentHome, 1, 'opened by its address, there was no page before');
            assert.ok(/reload/.test(notices[1].message), notices[1].message);
            notices[1].onClick();
            assert.strictEqual(opened, 1);
        } finally {
            adminFile.load = load;
            adminFile.failures = failures;
        }
    });
});
