import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import Service from '@ember/service';

module('Unit | Controller | auth/reset-password', function (hooks) {
    setupTest(hooks);

    test('resetPassword posts the reset and transitions to login', async function (assert) {
        class FetchStub extends Service {
            post(path, body) {
                this.posted = { path, body };
                return Promise.resolve();
            }
        }
        class NotificationsStub extends Service {
            success() {
                this.succeeded = true;
            }
            serverError() {}
        }
        this.owner.register('service:fetch', FetchStub);
        this.owner.register('service:notifications', NotificationsStub);

        const controller = this.owner.lookup('controller:auth/reset-password');
        let transitioned;
        controller.router.transitionTo = (route) => {
            transitioned = route;
            return Promise.resolve();
        };
        controller.model = { id: 'link_1' };
        controller.code = '123456';
        controller.password = 'newpass';

        await controller.resetPassword.perform({ preventDefault() {} });

        assert.deepEqual(
            this.owner.lookup('service:fetch').posted.body,
            {
                link: 'link_1',
                code: '123456',
                password: 'newpass',
                password_confirmation: 'newpass',
            },
            'the one field goes twice'
        );
        assert.true(this.owner.lookup('service:notifications').succeeded);
        assert.strictEqual(transitioned, 'auth.login');
    });

    test('resetPassword shows a server error and does not transition', async function (assert) {
        class FetchStub extends Service {
            post() {
                return Promise.reject(new Error('bad code'));
            }
        }
        this.owner.register('service:fetch', FetchStub);

        const controller = this.owner.lookup('controller:auth/reset-password');
        let transitioned = false;
        controller.router.transitionTo = () => {
            transitioned = true;
            return Promise.resolve();
        };
        controller.model = { id: 'link_1' };

        await controller.resetPassword.perform({ preventDefault() {} });

        assert.strictEqual(controller.error, 'bad code');
        assert.false(transitioned, 'stays on the reset screen on error');
        assert.false(controller.asksForCode, 'another error says nothing about the code');
    });

    test('a refused code can be typed', async function (assert) {
        class FetchStub extends Service {
            error = new Error('Invalid password reset request!');
            post() {
                return Promise.reject(this.error);
            }
        }
        this.owner.register('service:fetch', FetchStub);

        const controller = this.owner.lookup('controller:auth/reset-password');
        controller.model = { id: 'link_1' };
        controller.code = 'old';
        assert.false(controller.asksForCode);

        await controller.resetPassword.perform({ preventDefault() {} });
        assert.strictEqual(controller.error, 'Invalid password reset request!');
        assert.true(controller.asksForCode);

        this.owner.lookup('service:fetch').error = new Error('The password is too short.');
        await controller.resetPassword.perform({ preventDefault() {} });
        assert.true(controller.asksForCode, 'the field stays after another error');
    });

    test('the password can be shown and hidden again', function (assert) {
        const controller = this.owner.lookup('controller:auth/reset-password');
        assert.false(controller.showPassword);

        controller.toggleShowPassword();
        assert.true(controller.showPassword);

        controller.toggleShowPassword();
        assert.false(controller.showPassword);
    });
});
