import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, settled, click, fillIn, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminFlowComponent from '@fleetbase/console/components/admin/flow';

module('Integration | Component | admin/flow', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.started = 0;
        this.confirmed = [];
        this.confirmError = null;
        this.challengeError = null;

        class AdminConfirmStub extends Service {
            @tracked challenge = null;
            hint = 'Sent to o***@x.test';
            start() {
                context.started += 1;
                this.challenge = context.challengeError ? { error: context.challengeError } : { method: 'email' };
                return Promise.resolve(this.challenge);
            }
            confirm(code) {
                context.confirmed.push(code);
                return context.confirmError ? Promise.reject(context.confirmError) : Promise.resolve('token-1');
            }
        }

        this.owner.register('service:admin-confirm', AdminConfirmStub);
        this.submitted = [];
        this.closed = [];
        this.onSubmit = (token) => {
            this.submitted.push(token);
            return { done: true };
        };
        this.onClose = (result) => this.closed.push(result);
        this.captured = captureComponent(this.owner, 'admin/flow', AdminFlowComponent);
    });

    test('Details → Preview → Confirm: typed phrase and 2FA code, then the result in place', async function (assert) {
        this.canContinue = false;
        await render(hbs`
            <Admin::Flow @id="suspend" @title="Suspend Acme" @phrase="Acme" @canContinue={{this.canContinue}} @onSubmit={{this.onSubmit}} @onClose={{this.onClose}}>
                <:details><p data-test-details>Why</p></:details>
                <:preview><p data-test-preview>What happens</p></:preview>
                <:result as |result|><p data-test-result>{{if result.done "Suspended"}}</p></:result>
            </Admin::Flow>
        `);
        const flow = this.captured.instance;

        assert.deepEqual(
            flow.steps.map(({ id, label, number, isCurrent }) => ({ id, label, number, isCurrent })),
            [
                { id: 'details', label: 'Details', number: 1, isCurrent: true },
                { id: 'preview', label: 'Preview', number: 2, isCurrent: false },
                { id: 'confirm', label: 'Confirm', number: 3, isCurrent: false },
            ]
        );
        assert.dom('[data-test-details]').exists();
        assert.strictEqual(this.started, 0, 'no code is asked for before Confirm');
        assert.false(flow.canContinue, 'Details waits on @canContinue');
        assert.dom('[data-test-flow-next]').isDisabled();
        assert.dom('[data-test-flow-next]').hasText('Preview');
        flow.next();
        assert.strictEqual(flow.index, 0, 'next does nothing while it may not continue');

        this.set('canContinue', true);
        await click('[data-test-flow-next]');
        assert.strictEqual(flow.step, 'preview');
        assert.dom('[data-test-preview]').exists();
        assert.true(flow.canContinue, 'Preview always continues');
        assert.dom('[data-test-flow-next]').hasText('Continue');

        await click('[data-test-flow-next]');
        assert.strictEqual(flow.step, 'confirm');
        assert.true(flow.isLast);
        assert.strictEqual(this.started, 1, 'Confirm asks for the admin’s code');
        assert.dom('[data-test-flow-code]').exists();
        assert.dom('.console-admin-flow-field small').hasText('Sent to o***@x.test');
        assert.false(flow.canSubmit);
        assert.dom('[data-test-flow-submit]').isDisabled();

        await fillIn('[data-test-flow-phrase]', '  acme ');
        assert.true(flow.phraseMatches, 'the phrase is matched without case or spaces');
        await fillIn('[data-test-flow-code]', '123 45');
        assert.false(flow.codeReady, 'five digits are not a code');
        await fillIn('[data-test-flow-code]', '123 456');
        assert.true(flow.codeReady);
        assert.true(flow.canSubmit);

        await click('[data-test-flow-submit]');
        assert.deepEqual(this.confirmed, ['123 456']);
        assert.deepEqual(this.submitted, ['token-1'], 'the code is traded for a token @onSubmit sends');
        assert.strictEqual(flow.step, 'result');
        assert.dom('[data-test-result]').hasText('Suspended');
        assert.dom('.console-admin-flow-steps').doesNotExist();

        await click('[data-test-flow-done]');
        assert.deepEqual(this.closed, [{ done: true }], 'closing hands back the result');
    });

    test('a phrase typed wrong keeps Confirm shut', async function (assert) {
        await render(hbs`<Admin::Flow @title="Delete" @phrase="Acme" @hasDetails={{false}} @hasPreview={{false}} @twoFa={{false}} @onSubmit={{this.onSubmit}} />`);
        const flow = this.captured.instance;

        await fillIn('[data-test-flow-phrase]', 'Acne');
        assert.false(flow.phraseMatches);
        assert.false(flow.canSubmit);
        assert.dom('[data-test-flow-submit]').isDisabled();
    });

    test('Back and the done steps go back; a step ahead is not a shortcut', async function (assert) {
        await render(hbs`
            <Admin::Flow @title="Archive" @detailsLabel="Reason" @twoFa={{false}} @onSubmit={{this.onSubmit}}>
                <:details>Why</:details>
                <:preview>What</:preview>
            </Admin::Flow>
        `);
        const flow = this.captured.instance;
        assert.strictEqual(flow.steps[0].label, 'Reason', '@detailsLabel names the first step');

        await click('[data-test-flow-next]');
        await click('[data-test-flow-next]');
        assert.strictEqual(flow.step, 'confirm');
        assert.strictEqual(this.started, 0, 'without 2FA no code is asked for');
        assert.dom('[data-test-flow-code]').doesNotExist();
        assert.true(flow.codeReady);

        flow.goTo(flow.steps[2]);
        assert.strictEqual(flow.index, 2, 'the current step is not a jump');
        await click('.console-admin-flow-step.is-done button');
        assert.strictEqual(flow.index, 0, 'a done step is');

        await click('[data-test-flow-next]');
        flow.error = 'stale';
        await click('.console-admin-flow-back');
        assert.strictEqual(flow.index, 0);
        assert.strictEqual(flow.error, null, 'going back clears the error');
        flow.back();
        assert.strictEqual(flow.index, 0, 'never before the first step');
    });

    test('without Preview, Details continues straight to Confirm', async function (assert) {
        await render(hbs`<Admin::Flow @title="Reset" @hasPreview={{false}} @twoFa={{false}}><:details>Why</:details></Admin::Flow>`);

        assert.dom('[data-test-flow-next]').hasText('Continue');
        assert.deepEqual(
            this.captured.instance.steps.map(({ id }) => id),
            ['details', 'confirm']
        );
    });

    test('a flow that opens on Confirm asks for the code after its first render', async function (assert) {
        await render(hbs`<Admin::Flow @title="Flush" @hasDetails={{false}} @hasPreview={{false}} @onSubmit={{this.onSubmit}} />`);

        assert.strictEqual(this.captured.instance.step, 'confirm');
        assert.strictEqual(this.started, 1);
        assert.dom('[data-test-flow-next]').doesNotExist();
    });

    test('an admin without 2FA cannot confirm, and is told why', async function (assert) {
        this.challengeError = 'Set up two-factor first.';
        await render(hbs`<Admin::Flow @title="Flush" @hasDetails={{false}} @hasPreview={{false}} @onSubmit={{this.onSubmit}} />`);

        const flow = this.captured.instance;

        assert.dom('.console-admin-flow-backdrop').containsText('Set up two-factor first.');
        assert.dom('[data-test-flow-code]').doesNotExist();
        flow.code = '123456';
        assert.false(flow.canSubmit, 'a challenge that failed blocks Confirm');
    });

    test('a failed submit stays on Confirm with its reason', async function (assert) {
        this.onSubmit = () => Promise.reject(new Error('Server said no'));
        await render(hbs`<Admin::Flow @title="Flush" @hasDetails={{false}} @hasPreview={{false}} @twoFa={{false}} @onSubmit={{this.onSubmit}} />`);
        const flow = this.captured.instance;

        await click('[data-test-flow-submit]');
        assert.strictEqual(flow.error, 'Server said no');
        assert.strictEqual(flow.step, 'confirm');
        assert.dom('[role="alert"]').hasText('Server said no');
    });

    test('an error without a message reads the server’s first error, else a plain line', async function (assert) {
        this.confirmError = { errors: ['That code did not work.'] };
        await render(hbs`<Admin::Flow @title="Flush" @hasDetails={{false}} @hasPreview={{false}} @onSubmit={{this.onSubmit}} />`);

        const flow = this.captured.instance;

        flow.code = '123456';
        await flow.submit.perform();
        assert.strictEqual(flow.error, 'That code did not work.');
        assert.deepEqual(this.submitted, [], 'nothing is sent without a token');

        this.confirmError = {};
        await flow.submit.perform();
        assert.strictEqual(flow.error, 'This could not be done.');

        this.confirmError = null;
        await flow.submit.perform();
        assert.strictEqual(flow.error, null, 'a new try clears it');
        assert.strictEqual(flow.step, 'result');
    });

    test('a submit without @onSubmit, or one that returns nothing, still shows a result', async function (assert) {
        await render(hbs`<Admin::Flow @title="Flush" @hasDetails={{false}} @hasPreview={{false}} @twoFa={{false}} />`);
        const flow = this.captured.instance;

        await flow.submit.perform();
        assert.deepEqual(flow.result, {});
        assert.strictEqual(flow.step, 'result');

        flow.close();
        assert.deepEqual(this.closed, [], 'without @onClose, closing is a no-op');
    });

    test('Escape closes, but not while it is submitting', async function (assert) {
        let finish;
        this.onSubmit = () => new Promise((resolve) => (finish = resolve));
        await render(hbs`<Admin::Flow @title="Flush" @hasDetails={{false}} @hasPreview={{false}} @twoFa={{false}} @onSubmit={{this.onSubmit}} @onClose={{this.onClose}} />`);
        const flow = this.captured.instance;

        await triggerKeyEvent('.console-admin-flow-backdrop', 'keydown', 'Enter');
        assert.deepEqual(this.closed, [], 'other keys do nothing');

        flow.submit.perform();
        await triggerKeyEvent('.console-admin-flow-backdrop', 'keydown', 'Escape');
        assert.deepEqual(this.closed, [], 'a submit in flight is not walked away from');
        assert.false(flow.canSubmit);

        finish({ ok: true });
        await settled();
        await triggerKeyEvent('.console-admin-flow-backdrop', 'keydown', 'Escape');
        assert.deepEqual(this.closed, [{ ok: true }]);
    });
});
