import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, fillIn, find, triggerEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

const FIELD = '[data-test-otp-boxes] input';
const BUTTON = '[data-test-code-submit]';

module('Integration | Component | auth/code-form', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.owner.lookup('service:intl').setLocale('en-us');

        this.sent = [];
        this.code = undefined;
        this.error = null;
        this.isRunning = false;
        this.setCode = (code) => this.set('code', code);
        this.send = () => this.sent.push(this.code);
        this.show = () =>
            render(hbs`
                <Auth::CodeForm @code={{this.code}} @onCode={{this.setCode}} @onSubmit={{this.send}} @isRunning={{this.isRunning}} @error={{this.error}} @text="Confirm">
                    <span data-test-extra></span>
                </Auth::CodeForm>
            `);
    });

    test('a code sends itself once its last digit is in', async function (assert) {
        await this.show();
        assert.dom(BUTTON).hasText('Confirm').isDisabled();
        assert.dom(FIELD).hasAria('label', '6-digit code');
        assert.dom('form [data-test-extra]').exists();

        await fillIn(FIELD, '123');
        await triggerEvent('form', 'submit');
        assert.strictEqual(this.code, '123');
        assert.deepEqual(this.sent, [], 'not before it is complete');

        await fillIn(FIELD, '123456');
        assert.deepEqual(this.sent, ['123456']);
        assert.dom(BUTTON).isEnabled();
    });

    test('a code that came with the link needs only the button', async function (assert) {
        this.code = '123456';
        await this.show();

        assert.dom('[data-test-otp-boxes]').doesNotExist();
        assert.deepEqual(this.sent, [], 'it does not send itself');

        await click(BUTTON);
        assert.deepEqual(this.sent, ['123456']);
    });

    test('a refused code empties the boxes and says why', async function (assert) {
        this.code = '123456';
        this.send = () => this.set('error', 'Wrong code');
        await this.show();

        await click(BUTTON);

        assert.strictEqual(this.code, '');
        assert.dom(FIELD).hasValue('');
        assert.dom('[data-test-otp-boxes]').hasClass('is-invalid');
        assert.dom('[data-test-auth-error]').hasText('Wrong code').hasAttribute('role', 'alert');
        assert.dom(FIELD).hasAria('describedby', find('[data-test-auth-error]').id);
        assert.dom(BUTTON).isDisabled();
    });

    test('nothing is sent while a code is being checked', async function (assert) {
        this.code = '123456';
        this.isRunning = true;
        await this.show();

        assert.dom(BUTTON).isDisabled();
        assert.dom('form').hasAria('busy', 'true');

        await triggerEvent('form', 'submit');
        assert.deepEqual(this.sent, []);
    });
});
