import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, fillIn, findAll } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | auth/verify-email', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.owner.lookup('service:intl').setLocale('en-us');

        this.calls = [];
        this.setCode = (code) => this.set('code', code);
        this.send = () => this.calls.push(this.code);
        this.resendEmail = () => this.calls.push('email');
        this.resendBySms = () => this.calls.push('sms');
        this.show = () =>
            render(hbs`
                <Auth::VerifyEmail
                    @email={{this.email}}
                    @code={{this.code}}
                    @onCode={{this.setCode}}
                    @onSubmit={{this.send}}
                    @error={{this.error}}
                    @onResendEmail={{this.resendEmail}}
                    @onResendBySms={{this.resendBySms}}
                />
            `);
    });

    test('it says where the code went, when that is known', async function (assert) {
        await this.show();
        assert.dom('h1').hasText('Confirm your email');
        assert.dom('.fb-auth-lede').hasText('We emailed you a 6-digit code.');

        this.set('email', 'ron@fleetbase.io');
        assert.dom('.fb-auth-lede').hasText('We sent a 6-digit code to ron@fleetbase.io');
    });

    test('it sends the code, and asks for another by email or text', async function (assert) {
        await this.show();
        await fillIn('[data-test-otp-boxes] input', '123456');

        const [byEmail, bySms] = findAll('[data-test-verification-resend] button');
        await click(byEmail);
        await click(bySms);

        assert.deepEqual(this.calls, ['123456', 'email', 'sms']);
    });
});
