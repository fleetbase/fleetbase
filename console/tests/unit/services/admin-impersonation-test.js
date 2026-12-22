import { module, test } from 'qunit';
import Service from '@ember/service';
import { setupTest } from '@fleetbase/console/tests/helpers';
import window from 'ember-window-mock';
import { SAVED_SESSION_KEY } from '@fleetbase/console/services/admin-impersonation';

module('Unit | Service | admin-impersonation', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        const self = this;
        this.log = [];
        this.deleteFails = false;
        this.owner.register(
            'service:fetch',
            class extends Service {
                async delete(path) {
                    self.log.push(['delete', path]);
                    if (self.deleteFails) {
                        throw new Error('gone');
                    }
                }
            }
        );
        this.owner.register(
            'service:session',
            class extends Service {
                data = { authenticated: { token: 'admin-token', user: 'user_admin' } };
                session = {
                    _setup: async (authenticator, data, trigger) => self.log.push(['_setup', authenticator, data, trigger]),
                };
                manuallyAuthenticate(token) {
                    self.log.push(['manuallyAuthenticate', token]);
                }
            }
        );
        window.location.reload = () => this.log.push(['reload']);
        // The router is built at boot, before a test can register its own.
        Object.defineProperty(this.owner.lookup('service:router'), 'transitionTo', {
            configurable: true,
            value: async (name) => self.log.push(['transitionTo', name]),
        });
        this.service = this.owner.lookup('service:admin-impersonation');
        this.session = this.owner.lookup('service:session');
    });

    test('nothing saved, or something unreadable, is not an impersonation', function (assert) {
        assert.strictEqual(this.service.saved, null);
        assert.false(this.service.isActive);

        window.localStorage.setItem(SAVED_SESSION_KEY, '{not json');
        assert.strictEqual(this.service.saved, null);
        assert.false(this.service.isActive);
    });

    test('begin keeps the admin’s session, swaps to the impersonation token and reloads', async function (assert) {
        await this.service.begin('imp-token', { name: 'Ada', expiresAt: '2026-12-23T10:00:00Z' });

        assert.deepEqual(this.service.saved, { token: 'admin-token', name: 'Ada', expiresAt: '2026-12-23T10:00:00Z' });
        assert.true(this.service.isActive);
        assert.deepEqual(this.log, [['transitionTo', 'console'], ['_setup', 'authenticator:fleetbase', { token: 'imp-token', impersonator: 'user_admin' }, true], ['reload']]);
    });

    test('begin names the impersonator by token, or as admin, when it has less to go on', async function (assert) {
        this.session.data = { authenticated: { token: 'admin-token' } };
        await this.service.begin('imp-1');
        assert.deepEqual(this.log[1][2], { token: 'imp-1', impersonator: 'admin-token' });
        assert.deepEqual(this.service.saved, { token: 'admin-token' }, 'no name or expiry given');

        this.log.length = 0;
        this.session.data = undefined;
        await this.service.begin('imp-2', {});
        assert.deepEqual(this.log[1][2], { token: 'imp-2', impersonator: 'admin' });
        assert.false(this.service.isActive, 'there was no admin token to keep');
    });

    test('end logs it on the server and returns to the admin’s session', async function (assert) {
        window.localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify({ token: 'admin-token' }));
        await this.service.end();

        assert.deepEqual(this.log, [
            ['delete', 'admin/impersonations/current'],
            ['transitionTo', 'console'],
            ['manuallyAuthenticate', 'admin-token'],
        ]);
        assert.strictEqual(window.localStorage.getItem(SAVED_SESSION_KEY), null);
    });

    test('end returns to the admin even when the server call fails, and does nothing more without a saved session', async function (assert) {
        window.localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify({ token: 'admin-token' }));
        this.deleteFails = true;
        await assert.rejects(this.service.end(), /gone/);
        assert.deepEqual(this.log.at(-1), ['manuallyAuthenticate', 'admin-token']);
        assert.false(this.service.isActive);

        this.log.length = 0;
        this.deleteFails = false;
        await this.service.end();
        assert.deepEqual(this.log, [['delete', 'admin/impersonations/current']]);
    });
});
