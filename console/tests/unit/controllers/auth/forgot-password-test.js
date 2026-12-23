import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import Service from '@ember/service';
import { later } from '@ember/runloop';
import { settled } from '@ember/test-helpers';
import { RESEND_AFTER } from '@fleetbase/console/controllers/auth/forgot-password';

module('Unit | Controller | auth/forgot-password', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        this.posted = [];
        this.postRejectsWith = null;
        const context = this;

        class FetchStub extends Service {
            post(path, body) {
                context.posted.push({ path, body });
                return context.postRejectsWith ? Promise.reject(context.postRejectsWith) : Promise.resolve();
            }
        }
        this.owner.register('service:fetch', FetchStub);

        this.controller = this.owner.lookup('controller:auth/forgot-password');
        this.controller.email = 'ron@fleetbase.io';
    });

    hooks.afterEach(function () {
        // Five minutes long: teardown must not wait for it.
        this.controller.waitToResend.cancelAll();
    });

    test('sendSecureLink posts the email, flags the link as sent and waits before another', async function (assert) {
        const controller = this.controller;
        controller.canResend = true;
        let prevented = false;

        await controller.sendSecureLink.perform({ preventDefault: () => (prevented = true) });

        assert.true(prevented);
        assert.deepEqual(this.posted, [{ path: 'auth/get-magic-reset-link', body: { email: 'ron@fleetbase.io' } }]);
        assert.true(controller.isSent);
        assert.false(controller.canResend, 'the server would not send another yet');
        assert.true(controller.waitToResend.isRunning);
    });

    test('sendSecureLink shows a server error and stays unsent', async function (assert) {
        const controller = this.controller;
        this.postRejectsWith = new Error('nope');

        await controller.sendSecureLink.perform();

        assert.strictEqual(controller.error, 'nope');
        assert.false(controller.isSent);
        assert.false(controller.waitToResend.isRunning, 'nothing to wait for');

        this.postRejectsWith = null;
        await controller.sendSecureLink.perform();
        assert.strictEqual(controller.error, null, 'the next try starts clean');
    });

    test('another email starts the form again', async function (assert) {
        const controller = this.controller;
        await controller.sendSecureLink.perform();

        controller.useAnotherEmail();

        assert.false(controller.isSent);
        assert.strictEqual(controller.email, null);
    });
    test('another link can be asked for once the wait is over', async function (assert) {
        const controller = this.controller;
        await controller.sendSecureLink.perform();
        assert.false(controller.canResend);

        // Five minutes on the run loop's clock: a timer added now makes it look at the clock again.
        const realNow = Date.now;
        const start = realNow();
        Date.now = () => start + RESEND_AFTER + 1;
        try {
            later(() => {}, 0);
            await settled();
        } finally {
            Date.now = realNow;
        }

        assert.true(controller.canResend);
        assert.false(controller.waitToResend.isRunning);
    });
});
