import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminTwoFaPolicyComponent from '@fleetbase/console/components/admin/two-fa-policy';

/** Lets the task's fetch (a native promise, which settled() does not track) resolve. */
function flush() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

module('Integration | Component | admin/two-fa-policy', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.response = { enabled: true, method: 'email', enforced: false };
        this.fail = {};

        class FetchStub extends Service {
            get(path) {
                context.requests.push({ method: 'get', path });
                return context.fail.get ? Promise.reject(new Error('get failed')) : Promise.resolve(context.response);
            }
            post(path, payload) {
                context.requests.push({ method: 'post', path, payload });
                return context.fail.post ? Promise.reject(new Error('post failed')) : Promise.resolve({ status: 'ok' });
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
        this.owner.register('service:fetch', FetchStub);
        this.owner.register('service:notifications', NotificationsStub);
        this.notifications = () => this.owner.lookup('service:notifications');

        const captured = captureComponent(this.owner, 'admin/two-fa-policy', AdminTwoFaPolicyComponent);
        this.build = async () => {
            await render(hbs`<Admin::TwoFaPolicy />`);
            await flush();
            return captured.instance;
        };
    });

    test('it loads the policy, edits it and saves it', async function (assert) {
        const component = await this.build();

        assert.deepEqual(this.requests[0], { method: 'get', path: 'two-fa/config' });
        assert.deepEqual(component.twoFaSettings, { enabled: true, method: 'email', enforced: false });
        assert.dom('[data-test-admin-two-fa-save]').exists();

        component.onTwoFaToggled(false);
        component.onTwoFaMethodSelected('sms');
        component.onTwoFaEnforceToggled(true);
        assert.deepEqual(component.twoFaSettings, { enabled: false, method: 'sms', enforced: true });

        await click('[data-test-admin-two-fa-save]');
        await flush();
        assert.deepEqual(this.requests[1], { method: 'post', path: 'two-fa/config', payload: { twoFaSettings: { enabled: false, method: 'sms', enforced: true } } });
        assert.deepEqual(this.notifications().successes, ['Two-factor policy saved.']);
    });

    test('an empty answer keeps the blank policy', async function (assert) {
        this.response = null;
        const component = await this.build();

        assert.deepEqual(component.twoFaSettings, {});
    });

    test('a failed load or save is reported', async function (assert) {
        this.fail.get = true;
        this.fail.post = true;
        const component = await this.build();

        assert.deepEqual(component.twoFaSettings, {});
        await component.save.perform();
        assert.deepEqual(this.notifications().errors, ['get failed', 'post failed']);
        assert.deepEqual(this.notifications().successes, []);
    });
});
