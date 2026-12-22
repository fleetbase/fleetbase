import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminPagesSignInComponent from '@fleetbase/console/components/admin/pages/sign-in';

const LONG_ID = '389000755137-rj7pabcdefghijklmnop.apps.googleusercontent.com';

const CONFIG = () => ({
    oauth: {
        enabled: true,
        allow_registration: true,
        auto_link: true,
        providers: {
            google: { enabled: true, client_id: LONG_ID, client_secret: { configured: true, hint: '••••1a2b' } },
            apple: { enabled: false, client_id: 'com.acme.signin', team_id: 'TEAM1', private_key: { configured: false, hint: null } },
            microsoft: { enabled: false, tenant: 'acme.onmicrosoft.com', client_id: 'ms-id', client_secret: { configured: true } },
            github: { enabled: false },
        },
    },
    providers: [
        { id: 'google', label: 'Google', schema: { client_id: { label: 'Client ID' }, client_secret: { label: 'Secret', secret: true } } },
        { id: 'apple', label: 'Apple', schema: { client_id: { label: 'Services ID' }, team_id: { label: 'Team ID' }, private_key: { label: 'Key', secret: true } } },
        { id: 'microsoft', label: 'Microsoft', schema: { tenant: { label: 'Tenant' }, client_id: { label: 'Client ID' }, client_secret: { label: 'Secret', secret: true } } },
        { id: 'github', label: 'GitHub', schema: { client_id: { label: 'Client ID' }, client_secret: { label: 'Secret', secret: true } } },
    ],
});

const POLICY = {
    admin_two_fa_required: true,
    admin_two_fa_grace_days: 7,
    session_lifetime_minutes: 2880,
    impersonation: { enabled: true, max_minutes: 45, reason_required: true, notify_user: true },
};

module('Integration | Component | admin/pages/sign-in', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/pages/sign-in', AdminPagesSignInComponent);
        this.build = async (capabilities, routes) => {
            const stubs = stubAdminServices(this.owner, capabilities);
            // The page loads the capabilities itself.
            Object.assign(stubs.routes, { 'get admin/capabilities': { capabilities } }, routes);
            await render(hbs`<Admin::Pages::SignIn />`);
            await this.captured.instance.load.last;
            await settled();
            return { stubs, component: this.captured.instance };
        };
    });

    test('it lists each provider by what it signs in with and its state', async function (assert) {
        const { component } = await this.build(
            { security_policy: true },
            {
                'get settings/oauth-config': CONFIG(),
                'get two-fa/config': { enabled: true, method: 'email' },
                'get admin/security-policy': { policy: POLICY },
            }
        );

        assert.deepEqual(
            component.providerRows.map((row) => [row.provider.id, row.enabled, row.status.label, row.summary, row.canToggle]),
            [
                ['google', true, 'On', '389000755137-rj7p….apps.googleusercontent.com · secret ••••1a2b', true],
                ['apple', false, 'Off', 'com.acme.signin · team TEAM1', false],
                ['microsoft', false, 'Off', 'Tenant acme.onmicrosoft.com · secret ••••', false],
                ['github', false, 'Not set up', 'No credentials yet', false],
            ]
        );
        assert.dom('[data-test-sign-in-provider]').exists({ count: 4 });
        assert.true(component.hasPolicy);
        assert.strictEqual(component.policyNote, '');
        assert.false(component.isBusy);
        assert.deepEqual(
            component.methodOptions.map((option) => option.value),
            ['email', 'sms']
        );
        assert.deepEqual(component.changes, [], 'nothing changed yet');
        assert.strictEqual(component.sessionDays, 2);
        assert.strictEqual(component.impersonationSummary, 'Reason required · 15 to 45 min · banner · user told · logged');
        assert.strictEqual(component.adminTwoFaSub, 'On · admins without 2FA lose admin pages after the grace period');

        component.values = { ...component.values, google: { ...component.values.google, client_id: 'short' } };
        assert.strictEqual(component.providerRows[0].summary, 'short · secret ••••1a2b');

        component.testResults = { apple: { verified: true }, github: { verified: false, message: 'Bad' } };
        assert.deepEqual(component.providerRows[1].status, { tone: 'ok', label: 'Tested' });
        assert.deepEqual(component.providerRows[3].status, { tone: 'critical', label: 'Failed' });

        await click('[data-test-sign-in-edit="apple"]');
        assert.strictEqual(component.editing, 'apple');
        assert.strictEqual(component.editingRow.provider.id, 'apple');
        component.closeEditor();
        assert.strictEqual(component.editingRow, null);
    });

    test('every change is named in the save bar and saved together', async function (assert) {
        const { stubs, component } = await this.build(
            { security_policy: true },
            {
                'get settings/oauth-config': CONFIG(),
                'get two-fa/config': { enabled: false },
                'get admin/security-policy': { policy: POLICY },
                'post settings/oauth-config': CONFIG(),
                'put admin/security-policy': { policy: { ...POLICY, admin_two_fa_grace_days: 14 } },
            }
        );

        component.updateField('apple', 'client_id', 'com.acme.new');
        component.enabled = false;
        component.setTwoFa('enabled', true);
        component.setTwoFa('method', 'sms');
        component.setPolicyNumber('admin_two_fa_grace_days', { target: { value: '14' } });
        component.setSessionDays({ target: { value: '3' } });
        component.setImpersonation('notify_user', false);
        component.setImpersonationNumber('max_minutes', { target: { value: '60' } });
        component.setPolicy('admin_two_fa_required', false);

        assert.deepEqual(component.changedLabels, [
            'Apple',
            'Sign-in options',
            'Two-factor sign-in',
            '2FA method',
            'Require 2FA for admins',
            'Admin grace period',
            'Session lifetime',
            'Impersonation',
        ]);
        assert.strictEqual(component.policy.session_lifetime_minutes, 3 * 1440);
        assert.strictEqual(component.impersonationSummary, 'Reason required · 15 to 60 min · banner · user not told · logged');
        assert.strictEqual(component.adminTwoFaSub, 'Off · admins choose for themselves');

        await component.saveAll.perform();
        assert.deepEqual(
            stubs.requests.filter((request) => request.method !== 'get').map((request) => [request.method, request.path]),
            [
                ['post', 'settings/oauth-config'],
                ['post', 'two-fa/config'],
                ['put', 'admin/security-policy'],
            ]
        );
        assert.deepEqual(stubs.requests.find((request) => request.path === 'two-fa/config' && request.method === 'post').data, { twoFaSettings: { enabled: true, method: 'sms' } });
        assert.deepEqual(stubs.notifications.success, ['Saved the sign-in providers, two-factor policy, security policy.']);
        assert.strictEqual(component.policy.admin_two_fa_grace_days, 14, 'the server answer wins');
        assert.deepEqual(component.changes, []);

        component.setPolicy('admin_two_fa_grace_days', 30);
        stubs.routes['put admin/security-policy'] = null;
        await component.saveAll.perform();
        assert.strictEqual(component.policySaved.admin_two_fa_grace_days, 30, 'an empty answer keeps what was sent');

        component.setTwoFa('enforced', true);
        stubs.routes['post two-fa/config'] = new Error('invalid');
        await component.saveAll.perform();
        assert.deepEqual(stubs.notifications.serverError, ['invalid']);
        assert.deepEqual(component.changedLabels, ['Require 2FA for everyone']);
    });

    test('discard puts back what was saved', async function (assert) {
        const { component } = await this.build(
            { security_policy: true },
            {
                'get settings/oauth-config': CONFIG(),
                'get two-fa/config': null,
                'get admin/security-policy': { policy: POLICY },
            }
        );
        assert.deepEqual(component.twoFa, {}, 'no two-factor answer, nothing set');

        component.updateField('google', 'client_secret', 'typed-secret');
        component.toggleProvider('google', false);
        component.allowRegistration = false;
        component.autoLink = false;
        component.setTwoFa('enabled', true);
        component.setPolicy('admin_two_fa_required', false);
        component.testResults = { google: { verified: true } };
        assert.true(component.changes.length > 0);

        component.discard();
        assert.deepEqual(component.changes, []);
        assert.strictEqual(component.values.google.client_secret, '', 'a typed secret is cleared');
        assert.true(component.values.google.enabled);
        assert.false(component.values.apple.enabled);
        assert.deepEqual(component.testResults, {});
        assert.true(component.policy.admin_two_fa_required);
    });

    test('without the security policy or any oauth answer', async function (assert) {
        const { stubs, component } = await this.build(
            {},
            {
                'get settings/oauth-config': new Error('oauth down'),
                'get two-fa/config': new Error('x'),
            }
        );

        assert.deepEqual(stubs.notifications.serverError, ['oauth down']);
        assert.strictEqual(stubs.requests.filter((request) => request.path === 'admin/security-policy').length, 0);
        assert.false(component.hasPolicy);
        assert.strictEqual(component.policyNote, 'Needs the admin security policy on the server (core-api PR #357).');
        assert.strictEqual(component.policy, null);
        assert.strictEqual(component.sessionDays, '');
        assert.strictEqual(component.impersonationSummary, 'Reason required · 15 to 60 min · banner · user told · logged', 'the defaults');
        assert.strictEqual(component.adminTwoFaSub, 'On · admins without 2FA lose admin pages after the grace period');
        assert.dom(this.element).containsText('No sign-in providers are available on this server.');

        component.discard();
        assert.strictEqual(component.policy, null);
        assert.deepEqual(component.changes, [], 'nothing saved, nothing to compare');

        component.setTwoFa('enabled', true);
        await component.saveAll.perform();
        assert.deepEqual(stubs.notifications.success, ['Saved the two-factor policy.']);

        component.setImpersonation('enabled', false);
        assert.deepEqual(component.policy, { impersonation: { enabled: false } });
        assert.strictEqual(component.impersonationSummary, 'Off · nobody can sign in as another user');

        component.policy = { impersonation: { enabled: true, reason_required: false, notify_user: true } };
        assert.strictEqual(component.impersonationSummary, 'No reason asked · 15 to 60 min · banner · user told · logged');
        component.setPolicyNumber('admin_two_fa_grace_days', { target: { value: 'x' } });
        assert.strictEqual(component.policy.admin_two_fa_grace_days, null);
        component.setImpersonationNumber('max_minutes', { target: { value: '' } });
        assert.strictEqual(component.policy.impersonation.max_minutes, null);
        component.setSessionDays({ target: { value: '0' } });
        assert.strictEqual(component.policy.session_lifetime_minutes, null);
        component.setSessionDays({ target: { value: 'x' } });
        assert.strictEqual(component.policy.session_lifetime_minutes, null);
        component.policy = null;
        component.setImpersonation('enabled', true);
        assert.deepEqual(component.policy, { impersonation: { enabled: true } });
    });

    test('while it loads nothing is known yet; a policy missing keys compares them as unset', async function (assert) {
        let finish;
        const { component } = await (async () => {
            const stubs = stubAdminServices(this.owner, { security_policy: true });
            Object.assign(stubs.routes, {
                'get admin/capabilities': { capabilities: { security_policy: true } },
                'get settings/oauth-config': () => new Promise((resolve) => (finish = resolve)),
                'get admin/security-policy': { policy: { admin_two_fa_required: true } },
            });
            await render(hbs`<Admin::Pages::SignIn />`);
            return { component: this.captured.instance };
        })();

        assert.deepEqual([component.twoFa, component.twoFaSaved, component.policy, component.policySaved, component.tested], [{}, {}, null, null, false]);
        assert.true(component.isBusy);
        finish(null);
        await component.load.last;
        assert.deepEqual(component.policy, { admin_two_fa_required: true });
        assert.deepEqual(component.changes, []);
        component.setPolicy('admin_two_fa_grace_days', 3);
        assert.deepEqual(component.changedLabels, ['Admin grace period']);
    });

    test('a security policy that fails to load is left unset', async function (assert) {
        const { component } = await this.build(
            { security_policy: true },
            {
                'get settings/oauth-config': CONFIG(),
                'get admin/security-policy': new Error('x'),
            }
        );
        assert.true(component.hasPolicy);
        assert.strictEqual(component.policy, null);
        assert.strictEqual(component.policySaved, null);
    });

    test('Test sign-in asks each provider with credentials', async function (assert) {
        const { stubs, component } = await this.build(
            {},
            {
                'get settings/oauth-config': CONFIG(),
                'post settings/test-oauth-config': (body) => ({ verified: body.provider === 'google' }),
            }
        );

        await click('[data-test-sign-in-test-all]');
        assert.deepEqual(
            stubs.requests.filter((request) => request.path === 'settings/test-oauth-config').map((request) => request.data.provider),
            ['google', 'apple', 'microsoft'],
            'github has nothing to test'
        );
        assert.true(component.tested);
        assert.deepEqual(
            component.providerRows.map((row) => row.status.label),
            ['Tested', 'Failed', 'Failed', 'Not set up']
        );
    });

    test('copy puts a value on the clipboard', async function (assert) {
        const { stubs, component } = await this.build({}, { 'get settings/oauth-config': CONFIG() });
        const written = [];
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (value) => written.push(value) } });
        try {
            component.copy('https://api.test/callback');
            component.copy();
            Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
            component.copy('x');
        } finally {
            // The own property shadowed Navigator.prototype's getter; removing it restores the real one.
            delete navigator.clipboard;
        }
        assert.deepEqual(written, ['https://api.test/callback', '']);
        assert.deepEqual(stubs.notifications.success, ['Copied.', 'Copied.', 'Copied.']);
    });
});
