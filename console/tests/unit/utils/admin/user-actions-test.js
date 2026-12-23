import { module, test } from 'qunit';
import { userStatus, isAdminUser, hasTwoFa, userActions, USER_ACTIONS } from '@fleetbase/console/utils/admin/user-actions';

const capabilities = (keys = []) => ({
    has: (key) => keys.includes(key),
    note: (key) => `needs ${key}`,
});
const ids = (items) => items.map((item) => item.id);

module('Unit | Utility | admin/user-actions', function () {
    test('userStatus: null is Not activated; suspended and inactive both read Suspended', function (assert) {
        assert.deepEqual(userStatus({ status: 'active' }), { key: 'active', label: 'Active', tone: 'ok' });
        assert.deepEqual(userStatus({ status: 'suspended' }), { key: 'suspended', label: 'Suspended', tone: 'critical' });
        assert.strictEqual(userStatus({ status: 'inactive' }).key, 'suspended');
        assert.deepEqual(userStatus({ status: null }), { key: 'not_activated', label: 'Not activated', tone: 'neutral' });
        assert.strictEqual(userStatus(undefined).key, 'not_activated');
        assert.strictEqual(userStatus({ status: 'pending' }).key, 'not_activated');
    });

    test('isAdminUser reads is_admin, the admin relation or the user type', function (assert) {
        assert.true(isAdminUser({ is_admin: true }));
        assert.false(isAdminUser({ is_admin: false, type: 'admin' }), 'an explicit flag wins');
        assert.true(isAdminUser({ admin: { is_admin: true } }));
        assert.true(isAdminUser({ type: 'admin' }));
        assert.false(isAdminUser({ type: 'user' }));
        assert.false(isAdminUser(null));
    });

    test('hasTwoFa reads either flag or the meta', function (assert) {
        assert.true(hasTwoFa({ two_fa_enabled: true }));
        assert.true(hasTwoFa({ two_factor_enabled: true }));
        assert.true(hasTwoFa({ meta: { two_factor_enabled: true } }));
        assert.false(hasTwoFa({}));
        assert.false(hasTwoFa(undefined));
    });

    test('the actions follow the user: verification, two-factor, admin and suspension', function (assert) {
        const fresh = { status: 'active', phone: '+6512345678', email_verified_at: '2026-01-01', phone_verified_at: null };
        assert.deepEqual(ids(userActions(fresh, capabilities())), ['impersonate', 'verify', 'password', 'sessions', 'sep-admin', 'grant-admin', 'sep-status', 'suspend']);

        const settled = { status: 'suspended', email_verified_at: '2026-01-01', is_admin: true, two_fa_enabled: true };
        assert.deepEqual(ids(userActions(settled, capabilities())), ['impersonate', 'password', 'sessions', 'two-fa', 'sep-admin', 'revoke-admin', 'sep-status', 'unsuspend']);

        const phoneVerified = { email_verified_at: '2026-01-01', phone: '+65', phone_verified_at: '2026-01-02' };
        assert.notOk(ids(userActions(phoneVerified, capabilities())).includes('verify'));

        assert.ok(ids(userActions(null, capabilities())).includes('verify'), 'no user reads as an unverified one');
    });

    test('an action is disabled with a note when the server lacks its capability; legacy ones still run', function (assert) {
        const items = userActions({ status: 'active' }, capabilities(['user_password_reset', 'impersonation']));
        const byId = Object.fromEntries(items.map((item) => [item.id, item]));

        assert.deepEqual([byId.impersonate.disabled, byId.impersonate.isLegacy, byId.impersonate.note], [false, false, null], 'legacy with the capability: not legacy');
        assert.deepEqual([byId.verify.disabled, byId.verify.isLegacy, byId.verify.note], [false, true, null], 'legacy without the capability');
        assert.deepEqual([byId.password.disabled, byId.password.isLegacy], [false, false]);
        assert.deepEqual([byId.sessions.disabled, byId.sessions.note], [true, 'needs user_sessions']);
        assert.strictEqual(
            byId['sep-admin'],
            USER_ACTIONS.find((item) => item.id === 'sep-admin'),
            'separators pass through'
        );
    });
});
