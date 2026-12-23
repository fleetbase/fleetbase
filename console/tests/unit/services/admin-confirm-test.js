import { module, test } from 'qunit';
import Service from '@ember/service';
import { setupTest } from '@fleetbase/console/tests/helpers';

module('Unit | Service | admin-confirm', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        const self = this;
        this.posted = [];
        this.answer = () => ({});
        this.owner.register(
            'service:fetch',
            class extends Service {
                async post(path, payload, options) {
                    self.posted.push({ path, payload, options });
                    return self.answer(path);
                }
            }
        );
        this.service = this.owner.lookup('service:admin-confirm');
    });

    test('start asks for a code and keeps the challenge', async function (assert) {
        assert.strictEqual(this.service.challenge, null);
        assert.strictEqual(this.service.hint, null, 'no hint before a challenge');

        this.answer = () => ({ method: 'email', destination: 'o***@x.test' });
        const challenge = await this.service.start();

        assert.deepEqual(this.posted, [{ path: 'admin/confirm/challenge', payload: {}, options: { rawError: true } }]);
        assert.strictEqual(this.service.challenge, challenge);
        assert.strictEqual(this.service.hint, 'Sent to o***@x.test');
    });

    test('the hint for an authenticator, and for a challenge without a destination', async function (assert) {
        this.answer = () => ({ method: 'authenticator' });
        await this.service.start();
        assert.strictEqual(this.service.hint, 'From your authenticator app');

        this.answer = () => ({ method: 'sms' });
        await this.service.start();
        assert.strictEqual(this.service.hint, null);
    });

    test('a failed start says why, and has no hint', async function (assert) {
        this.answer = () => {
            throw { code: 'two_fa_not_set_up' };
        };
        assert.deepEqual(await this.service.start(), {
            error: 'Set up two-factor on your own account first: destructive actions re-confirm with it.',
            code: 'two_fa_not_set_up',
        });
        assert.strictEqual(this.service.hint, null);

        this.answer = () => {
            throw { code: 'throttled', errors: ['Too many codes.'] };
        };
        assert.deepEqual(await this.service.start(), { error: 'Too many codes.', code: 'throttled' });

        this.answer = () => {
            throw undefined;
        };
        assert.deepEqual(await this.service.start(), { error: 'A code could not be sent.', code: undefined });
    });

    test('confirm trades the code, without its spaces, for a token', async function (assert) {
        this.answer = () => ({ confirm_token: 'tok_1', expires_at: 'later' });
        assert.strictEqual(await this.service.confirm('123 456'), 'tok_1');
        assert.deepEqual(this.posted[0], { path: 'admin/confirm', payload: { code: '123456' }, options: { rawError: true } });

        assert.strictEqual(await this.service.confirm(987654), 'tok_1', 'a number is a code too');
    });

    test('confirm throws with the server’s reason, or a plain one', async function (assert) {
        this.answer = () => {
            throw { errors: ['That code has expired.'] };
        };
        await assert.rejects(this.service.confirm('1'), /That code has expired\./);

        this.answer = () => {
            throw null;
        };
        await assert.rejects(this.service.confirm('1'), /That code did not work\./);
    });

    test('headers carry the token only when there is one', function (assert) {
        assert.deepEqual(this.service.headers('tok_1'), { 'X-Admin-Confirm': 'tok_1' });
        assert.deepEqual(this.service.headers(null), {});
    });
});
