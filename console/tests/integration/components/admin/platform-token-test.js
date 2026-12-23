import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminPlatformTokenComponent from '@fleetbase/console/components/admin/platform-token';

const TOKEN = 'flb_platform_0123456789abcdefWXYZ';

/** Lets the task's fetch (a native promise, which settled() does not track) resolve. */
function flush() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

module('Integration | Component | admin/platform-token', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.status = { configured: true, rotated_at: '2026-12-02T15:44:00', last_used_at: null };
        this.post = () => Promise.resolve({ configured: true, rotated_at: '2026-12-03T10:00:00', last_used_at: null, token: TOKEN });

        class FetchStub extends Service {
            get(path) {
                context.requests.push({ method: 'get', path });
                return Promise.resolve(context.status);
            }
            post(path) {
                context.requests.push({ method: 'post', path });
                return context.post();
            }
        }
        class NotificationsStub extends Service {
            successes = [];
            errors = [];
            success(message) {
                this.successes.push(message);
            }
            serverError(error) {
                this.errors.push(error.message);
            }
        }

        this.owner.lookup('service:intl').setLocale('en-us');
        this.owner.register('service:fetch', FetchStub);
        this.owner.register('service:notifications', NotificationsStub);
        this.notifications = () => this.owner.lookup('service:notifications');
        this.capabilities = this.owner.lookup('service:admin-capabilities');
        this.capabilities.capabilities = {};

        this.written = [];
        this.originalClipboard = navigator.clipboard;
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text) => this.written.push(text) } });

        const captured = captureComponent(this.owner, 'admin/platform-token', AdminPlatformTokenComponent);
        this.build = async () => {
            await render(hbs`<Admin::PlatformToken />`);
            await flush();
            return captured.instance;
        };
    });

    hooks.afterEach(function () {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: this.originalClipboard });
    });

    test('a configured token rotates through confirm, then copy once', async function (assert) {
        this.capabilities.capabilities = { audit_log: true };
        const component = await this.build();

        assert.dom('[data-test-admin-platform-token]').containsText('Configured');
        assert.dom('[data-test-admin-platform-token]').containsText('never · rotated 2 Dec 2026 15:44', 'dates read as the rest of System admin writes them');
        assert.true(component.hasAudit);

        await click('[data-test-platform-token-rotate]');
        assert.dom('[data-test-platform-token-dialog="confirm"]').containsText('Rotate platform API token');

        await click('[data-test-platform-token-confirm]');
        await flush();
        assert.dom('[data-test-platform-token-dialog="copy"]').exists('the dialog moves to the copy step');
        assert.dom('[data-test-platform-token-dialog]').containsText('Logged as “Platform token rotated”');
        assert.dom('.console-sp-reveal-value').hasText(`flb_platform_${'•'.repeat(22)}WXYZ`, 'the new token is masked');
        assert.dom('[data-test-platform-token-done]').isDisabled('Done waits for the copy');

        component.toggleReveal();
        assert.strictEqual(component.maskedToken, TOKEN, 'revealed, the whole token shows');
        component.toggleReveal();

        await click('[data-test-platform-token-copy]');
        assert.deepEqual(this.written, [TOKEN]);
        assert.true(component.copied);
        assert.dom('[data-test-platform-token-done]').isNotDisabled();

        component.toggleCopied(false);
        assert.false(component.copied);
        component.toggleCopied(true);

        // Escape closes only the confirm step: the token must not be lost by a stray key.
        await triggerKeyEvent('[data-test-platform-token-dialog]', 'keydown', 'Escape');
        assert.strictEqual(component.step, 'copy');

        await click('[data-test-platform-token-done]');
        assert.dom('[data-test-platform-token-dialog]').doesNotExist();
        assert.strictEqual(component.token, null, 'the token is forgotten once the dialog closes');
        assert.false(component.copied);
    });

    test('an unconfigured token is generated; Escape or another key on the confirm step', async function (assert) {
        this.status = { configured: false };
        const component = await this.build();

        assert.dom('[data-test-admin-platform-token]').containsText('Not configured');
        assert.false(component.hasAudit);
        assert.strictEqual(component.maskedToken, '', 'no token, nothing to mask');

        await click('[data-test-platform-token-generate]');
        assert.dom('[data-test-platform-token-dialog="confirm"]').containsText('Generate platform API token');

        await triggerKeyEvent('[data-test-platform-token-dialog]', 'keydown', 'Enter');
        assert.strictEqual(component.step, 'confirm', 'another key leaves the dialog open');

        await triggerKeyEvent('[data-test-platform-token-dialog]', 'keydown', 'Escape');
        assert.dom('[data-test-platform-token-dialog]').doesNotExist();

        component.token = 'short';
        assert.strictEqual(component.maskedToken, 'short', 'a short token is shown as it is');
    });

    test('the dialog cannot be closed while the rotation runs, and a failed one is reported', async function (assert) {
        let release;
        this.post = () =>
            new Promise((resolve, reject) => {
                release = { resolve, reject };
            });
        const component = await this.build();

        component.openRotate();
        const running = component.rotate.perform();
        component.closeDialog();
        assert.strictEqual(component.step, 'confirm', 'closing is ignored while rotating');

        release.reject(new Error('rotate failed'));
        await running;
        assert.deepEqual(this.notifications().errors, ['rotate failed']);
        assert.strictEqual(component.step, 'confirm', 'a failed rotation stays on confirm');
    });
});
