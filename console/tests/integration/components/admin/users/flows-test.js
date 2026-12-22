import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, fillIn, select } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import window from 'ember-window-mock';
import { format } from 'date-fns';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminUsersFlowsComponent, { USER_REASONS, IDENTITY_CHECKS } from '@fleetbase/console/components/admin/users/flows';

const USER = { uuid: 'uu1', id: 'u1', name: 'Ada', email: 'ada@acme.test', phone: '+1555', two_fa_enabled: true, primary_organization: { name: 'Primary' } };
const ORG = { uuid: 'org-uuid', name: 'Acme' };
const ALL = { user_moderation: true, user_two_fa_reset: true, user_sessions: true, user_admin_grant: true, impersonation: true, user_verify: true, user_password_reset: true };

module('Integration | Component | admin/users/flows', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/users/flows', AdminUsersFlowsComponent);
        this.closed = [];
        this.onClose = (result) => this.closed.push(result);
        this.build = async (flow, capabilities = ALL, routes = {}) => {
            const stubs = stubAdminServices(this.owner, capabilities);
            Object.assign(stubs.routes, { 'post admin/confirm': { confirm_token: 'tok' } }, routes);
            this.flow = { user: USER, ...flow };
            await render(hbs`<Admin::Users::Flows @flow={{this.flow}} @onClose={{this.onClose}} />`);
            return { stubs, component: this.captured.instance };
        };
        this.headers = { headers: { 'X-Admin-Confirm': 'tok' }, rawError: true };
    });

    test('suspend: scope, reason, preview and the typed name', async function (assert) {
        const { stubs, component } = await this.build({ id: 'suspend', organization: ORG }, ALL, { 'post admin/users/uu1/suspend': { audit_log: { public_id: 'audit_1' } } });

        assert.deepEqual([component.title, component.icon, component.tone, component.submitText, component.phrase], ['Suspend Ada', 'pause', 'critical', 'Suspend', 'Ada']);
        assert.deepEqual(component.reasons, USER_REASONS.suspend);
        assert.false(component.legacy);
        assert.true(component.hasPreview);
        assert.false(component.canContinue);
        assert.strictEqual(component.confirmNote, 'Ada cannot sign in to any organization until unsuspended.');

        await click('[role="tab"]:last-child');
        assert.strictEqual(component.scope, 'membership');
        assert.strictEqual(component.confirmNote, 'Ada loses access to Acme only; other memberships are untouched.');
        await select('[data-test-flow-reason]', 'Other');
        await fillIn('.console-admin-flow-field input[type="text"]', ' fake orders ');
        assert.strictEqual(component.finalReason, 'fake orders');
        await click('[data-test-flow-next]');
        assert.deepEqual(
            component.previewRows.map((row) => row.value),
            ['Membership · Acme', 'Every session and device', 'a***@acme.test']
        );
        component.setToggle('signOut', false);
        component.setToggle('notifyUser', false);
        component.setChoice('scope', 'account');
        assert.deepEqual(
            component.previewRows.map((row) => row.value),
            ['Account · every organization', 'No', 'No']
        );
        component.setChoice('scope', 'membership');
        component.setToggle('signOut', true);
        component.setToggle('notifyUser', true);

        await click('[data-test-flow-next]');
        await fillIn('[data-test-flow-phrase]', 'ada');
        await fillIn('[data-test-flow-code]', '123456');
        await click('[data-test-flow-submit]');
        const post = stubs.requests.find((request) => request.path === 'admin/users/uu1/suspend');
        assert.deepEqual(post.data, { scope: 'membership', company: 'org-uuid', reason: 'fake orders', note: null, sign_out: true, email_user: true });
        assert.deepEqual(post.options, this.headers);
        assert.dom(this.element).containsText('Recorded in the audit log as audit_1.');
        await click('[data-test-flow-done]');
        assert.strictEqual(this.closed[0].title, 'Ada suspended');

        component.setChoice('scope', 'account');
        component.note = 'n';
        await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { scope: 'account', company: undefined, reason: 'fake orders', note: 'n', sign_out: true, email_user: true });
    });

    test('bulk suspend and revoke run each person, one token for all', async function (assert) {
        const users = [
            { uuid: 'a', name: 'A' },
            { id: 'b', name: 'B' },
            { uuid: 'c', name: 'C' },
        ];
        const { stubs, component } = await this.build({ id: 'suspend', user: undefined, users, organization: ORG }, ALL, {
            'post admin/users/b/suspend': () => {
                throw { errors: ['Already suspended'] };
            },
        });
        assert.strictEqual(component.name, '3 members');
        assert.strictEqual(component.phrase, 'suspend 3');
        assert.strictEqual(component.user, users[0], 'the first person stands for the batch');
        assert.dom(this.element).doesNotContainText('Type the user’s name');

        component.reason = 'Abuse or spam';
        const result = await component.submit('tok');
        assert.deepEqual(result, { title: '2 of 3 members suspended', lines: [{ label: 'B', value: 'Already suspended' }], audit: { id: '2 entries' } });
        assert.deepEqual(
            stubs.requests.filter((request) => request.path.endsWith('/suspend')).map((request) => request.path),
            ['admin/users/a/suspend', 'admin/users/b/suspend', 'admin/users/c/suspend']
        );

        this.set('flow', { id: 'sessions', users, organization: ORG });
        assert.strictEqual(component.phrase, null, 'revoking sessions of several asks for no phrase');
        stubs.routes['post admin/users/a/sessions/revoke'] = new Error('a failed');
        stubs.routes['post admin/users/b/sessions/revoke'] = new Error('b failed');
        stubs.routes['post admin/users/c/sessions/revoke'] = { revoked: { tokens: 2 } };
        const revoked = await component.submit('tok');
        assert.strictEqual(revoked.title, '1 of 3 members signed out everywhere');

        stubs.routes['post admin/users/c/sessions/revoke'] = new Error('c failed');
        await assert.rejects(component.submit('tok'), /a failed/, 'when none succeed the first failure is the error');
    });

    test('a batch where nobody succeeds and none said why', async function (assert) {
        const { component } = await this.build({ id: 'sessions', user: undefined, users: [] });
        assert.strictEqual(component.name, 'this user', 'an empty batch has no name');
        assert.deepEqual(component.user, {});
        assert.strictEqual(await component.submitEach('tok').catch((error) => error.message), 'This could not be done.');
    });

    test('unsuspend, two-fa, sessions, grant and revoke admin, password', async function (assert) {
        const { stubs, component } = await this.build({ id: 'unsuspend', organization: ORG }, ALL, {
            'post admin/users/uu1/sessions/revoke': { revoked: { tokens: 3, devices: 1 }, audit_log: { id: 'a' } },
            'post admin/users/uu1/password/reset': { sent_to: 'a***@acme.test', one_time_password: 'Temp-123' },
        });
        assert.true(component.canContinue);
        assert.strictEqual(component.phrase, null);
        assert.false(component.hasPreview);
        assert.deepEqual([component.title, component.icon, component.tone, component.submitText], ['Unsuspend Ada', 'play', 'info', 'Unsuspend']);
        let result = await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { scope: 'account', company: undefined, reason: 'Resolved' });
        assert.strictEqual(result.title, 'Ada can sign in again');
        component.scope = 'membership';
        component.reason = 'Suspended in error';
        await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { scope: 'membership', company: 'org-uuid', reason: 'Suspended in error' });

        this.set('flow', { id: 'two-fa', user: USER });
        component.reason = '';
        assert.deepEqual(
            [component.title, component.icon, component.tone, component.submitText, component.phrase],
            ['Reset two-factor for Ada', 'shield-halved', 'critical', 'Reset two-factor', 'Ada']
        );
        assert.deepEqual(component.identityChecks, IDENTITY_CHECKS);
        assert.false(component.canContinue);
        await select('[data-test-flow-reason]', 'Locked out');
        await select('.console-admin-flow-field select:not([data-test-flow-reason])', 'Call to the phone on file');
        assert.true(component.canContinue);
        assert.strictEqual(component.confirmNote, 'Ada signs in with a password only and is asked to set up two-factor again.');
        assert.deepEqual(
            component.previewRows.map((row) => row.value),
            ['Call to the phone on file', 'Yes', 'a***@acme.test']
        );
        component.signOut = false;
        component.notifyUser = false;
        assert.deepEqual(
            component.previewRows.map((row) => row.value),
            ['Call to the phone on file', 'No', 'No']
        );
        result = await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { reason: 'Locked out', identity_check: 'Call to the phone on file', email_user: false, end_sessions: false });
        assert.strictEqual(result.title, 'Two-factor reset for Ada');

        this.set('flow', { id: 'sessions', user: USER, session: { id: 's1', name: 'Chrome on Mac', where: 'Console' } });
        assert.deepEqual([component.title, component.submitText], ['Revoke Chrome on Mac', 'Revoke']);
        assert.deepEqual(
            component.previewRows.map((row) => row.value),
            ['Chrome on Mac (Console)', 'Password and two-factor']
        );
        result = await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { ids: ['s1'], reason: 'Locked out' });
        assert.deepEqual(result.lines, [
            { label: 'Tokens', value: 3 },
            { label: 'Devices', value: 1 },
        ]);
        this.set('flow', { id: 'sessions', user: USER });
        assert.deepEqual([component.title, component.submitText, component.icon, component.tone], ['Revoke the sessions of Ada', 'Revoke all', 'right-from-bracket', 'info']);
        assert.strictEqual(component.previewRows[0].value, 'Every console session, API token and device');
        stubs.routes['post admin/users/uu1/sessions/revoke'] = null;
        result = await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { all: true, reason: 'Locked out' });
        assert.deepEqual(
            result.lines.map((line) => line.value),
            [0, 0]
        );

        this.set('flow', { id: 'grant-admin', user: USER });
        assert.deepEqual([component.title, component.icon, component.tone, component.submitText], ['Make Ada a system admin', 'user-shield', 'warn', 'Grant system admin']);
        assert.strictEqual(component.confirmNote, 'Full access to every organization on this instance, including this page. Activation waits until their 2FA is on.');
        assert.deepEqual(
            component.previewRows.map((row) => row.value),
            ['Every organization, System admin', 'Never', 'On']
        );
        result = await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { reason: 'Locked out', expires_at: null, notify_admins: true });
        assert.deepEqual(result.lines, [{ label: 'Expires', value: 'Never' }]);
        await fillIn('input[type="date"]', '2027-01-15');
        assert.strictEqual(component.previewRows[1].value, format(new Date('2027-01-15'), 'd MMM yyyy'));
        result = await component.submit('tok');
        assert.deepEqual(result.lines, [{ label: 'Expires', value: '2027-01-15' }]);
        this.set('flow', { id: 'grant-admin', user: { ...USER, two_fa_enabled: false } });
        assert.strictEqual(component.previewRows[2].value, 'Off · activation waits');

        this.set('flow', { id: 'revoke-admin', user: USER });
        assert.deepEqual([component.title, component.icon, component.tone, component.submitText], ['Revoke system admin from Ada', 'user-slash', 'critical', 'Revoke system admin']);
        assert.strictEqual(component.confirmNote, 'Ada keeps their organization memberships and loses System admin at once.');
        assert.strictEqual(component.previewRows.length, 2);
        result = await component.submit('tok');
        assert.strictEqual(stubs.requests.at(-1).path, 'admin/users/uu1/admin/revoke');
        assert.strictEqual(result.title, 'Ada is no longer a system admin');

        this.set('flow', { id: 'password', user: USER });
        assert.deepEqual([component.title, component.icon, component.submitText, component.phrase], ['Reset the password of Ada', 'key', 'Send reset link', null]);
        assert.deepEqual(component.previewRows, []);
        result = await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { mode: 'link', sign_out: false, reason: 'Locked out' });
        assert.deepEqual(result.lines, [{ label: 'Sent to', value: 'a***@acme.test' }]);
        await click('[role="radio"]:last-child');
        assert.strictEqual(component.passwordMode, 'one_time');
        assert.strictEqual(component.submitText, 'Set one-time password');
        result = await component.submit('tok');
        assert.deepEqual([result.title, result.lines, result.secret], ['One-time password set', [], 'Temp-123']);
        component.passwordMode = 'link';
        stubs.routes['post admin/users/uu1/password/reset'] = null;
        result = await component.submit('tok');
        assert.deepEqual(result.lines, [{ label: 'Sent to', value: 'a***@acme.test' }], 'falls back to the masked email');
    });

    test('the password flow shows a one-time password in its result', async function (assert) {
        const { component } = await this.build({ id: 'password' }, ALL, { 'post admin/users/uu1/password/reset': { one_time_password: 'Temp-9' } });
        component.passwordMode = 'one_time';
        await select('[data-test-flow-reason]', 'Locked out');
        await click('[data-test-flow-next]');
        await fillIn('[data-test-flow-code]', '123456');
        await click('[data-test-flow-submit]');
        assert.dom('[data-test-flow-secret]').hasText('Temp-9');
    });

    test('verify sends a code or marks verified, and legacy marks the email', async function (assert) {
        const { stubs, component } = await this.build({ id: 'verify', organization: ORG }, ALL, { 'post admin/users/uu1/verify': { audit_log: { id: 'v' } } });
        assert.deepEqual([component.title, component.icon, component.submitText], ['Verify Ada', 'circle-check', 'Send verification']);
        assert.true(component.canContinue);
        assert.true(component.canVerifyPhone);
        assert.dom('[data-test-flow-code]').doesNotExist();

        let result = await component.submit(null);
        assert.deepEqual(stubs.requests.at(-1), { method: 'post', path: 'admin/users/uu1/verify', data: { channel: 'email', mode: 'send', evidence: null }, options: { rawError: true } });
        assert.strictEqual(result.title, 'Verification sent to Ada');
        assert.strictEqual(result.lines[0].label, 'Email');
        assert.true(result.lines[0].value.startsWith('Sent '));

        const radios = this.element.querySelectorAll('[role="radio"]');
        await click(radios[1]);
        assert.strictEqual(component.channel, 'phone');
        await click(radios[3]);
        assert.strictEqual(component.verifyMode, 'mark');
        assert.strictEqual(component.submitText, 'Mark verified');
        await fillIn('.console-admin-flow-field input', 'Called them');
        result = await component.submit(null);
        assert.deepEqual(stubs.requests.at(-1).data, { channel: 'phone', mode: 'mark', evidence: 'Called them' });
        assert.strictEqual(result.title, 'Ada marked verified');
        assert.strictEqual(result.lines[0].label, 'Phone');
        assert.true(result.lines[0].value.startsWith('Verified '));

        this.set('flow', { id: 'verify', user: { ...USER, phone_verified_at: '2026-01-01' }, organization: ORG, legacy: true });
        assert.false(component.canVerifyPhone);
        assert.true(component.legacy);
        result = await component.submit(null);
        assert.deepEqual(stubs.requests.at(-1), { method: 'patch', path: 'companies/org-uuid/users/uu1/verify', data: undefined, options: undefined });
        assert.deepEqual(result, { title: 'Ada marked verified', lines: [], legacy: true });
        assert.dom(this.element).containsText('Marks the email as verified for Acme.');
    });

    test('impersonating is logged and handed to the impersonation service', async function (assert) {
        const begun = [];
        class ImpersonationStub extends Service {
            begin(token, options) {
                begun.push([token, options]);
                return Promise.resolve();
            }
        }
        this.owner.register('service:admin-impersonation', ImpersonationStub);
        const { stubs, component } = await this.build({ id: 'impersonate', organization: ORG }, ALL, {
            'post admin/impersonations': { token: 'imp', impersonation: { expires_at: '2026-12-23T11:00:00Z' } },
        });
        assert.deepEqual([component.title, component.icon, component.tone, component.submitText], ['Impersonate Ada', 'right-to-bracket', 'warn', 'Start impersonating']);
        assert.strictEqual(component.confirmNote, 'You act as this person. Every page you open is logged against this impersonation.');
        assert.false(component.canContinue, 'a logged impersonation needs a reason');
        await select('[data-test-flow-reason]', 'Bug report');
        await select('.console-admin-flow-field select:not([data-test-flow-reason])', '15');
        assert.strictEqual(component.minutes, '15');
        assert.deepEqual(
            component.previewRows.map((row) => row.value),
            ['Ada', 'Acme', '15 minutes', 'Yes']
        );

        const result = await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data, { user: 'uu1', reason: 'Bug report', minutes: '15', notify_user: true, company: 'org-uuid' });
        assert.deepEqual(stubs.requests.at(-1).options, this.headers);
        assert.deepEqual(begun, [['imp', { name: 'Ada', expiresAt: '2026-12-23T11:00:00Z' }]]);
        assert.deepEqual(result, { title: 'Impersonating Ada', lines: [] });

        this.set('flow', { id: 'impersonate', user: { id: 'u5', name: 'Bo' } });
        stubs.routes['post admin/impersonations'] = { token: 'imp2' };
        await component.submit('tok');
        assert.deepEqual(stubs.requests.at(-1).data.company, undefined);
        assert.deepEqual(begun.at(-1), ['imp2', { name: 'Bo', expiresAt: undefined }]);
        assert.strictEqual(component.previewRows[1].value, '—');
        this.set('flow', { id: 'impersonate', user: USER });
        assert.strictEqual(component.previewRows[1].value, 'Primary', 'the primary organization without one given');
    });

    test('legacy impersonation signs in as the person and reloads', async function (assert) {
        const { stubs, component } = await this.build({ id: 'impersonate', isLegacy: true }, {}, { 'post auth/impersonate': { token: 'legacy' } });
        const transitions = [];
        const authenticated = [];
        let reloads = 0;
        Object.defineProperty(component, 'router', { configurable: true, value: { transitionTo: (...args) => transitions.push(args) } });
        Object.defineProperty(component, 'session', { configurable: true, value: { manuallyAuthenticate: (token) => authenticated.push(token) } });
        window.location.reload = () => reloads++;

        assert.true(component.legacy);
        assert.true(component.canContinue, 'no reason needed');
        assert.dom(this.element).containsText('You will be signed in as Ada until you end it from the banner.');
        assert.deepEqual(
            component.previewRows.map((row) => row.value),
            ['Ada', 'Primary', 'Until you end it', 'No']
        );

        const result = await component.submit(null);
        assert.deepEqual(stubs.requests.at(-1).data, { user: 'uu1' });
        assert.deepEqual(transitions, [['console']]);
        assert.deepEqual(authenticated, ['legacy']);
        assert.strictEqual(reloads, 1);
        assert.strictEqual(result.title, 'Impersonating Ada');
    });

    test('a failure names the server reason; an unknown action does nothing', async function (assert) {
        const { stubs, component } = await this.build({ id: 'revoke-admin', legacy: false }, ALL);
        component.reason = 'Left the team';
        stubs.routes['post admin/users/uu1/admin/revoke'] = () => {
            throw { errors: ['Last admin'] };
        };
        await assert.rejects(component.submit('tok'), /Last admin/);
        stubs.routes['post admin/users/uu1/admin/revoke'] = new Error('offline');
        await assert.rejects(component.submit('tok'), /offline/);
        stubs.routes['post admin/users/uu1/admin/revoke'] = () => {
            throw {};
        };
        await assert.rejects(component.submit('tok'), /This could not be done\./);

        this.set('flow', { id: 'unknown', user: { id: 'x' } });
        assert.deepEqual(component.reasons, []);
        assert.strictEqual(component.title, undefined);
        assert.true(component.legacy, 'an action without a capability is legacy');
        assert.strictEqual(component.maskedEmail, '—');
        assert.strictEqual(component.name, 'this user');
        assert.true(component.canContinue, 'with a reason');
        component.reason = '';
        assert.false(component.canContinue);
        assert.strictEqual(await component.submit('tok'), undefined);

        await render(hbs`<Admin::Users::Flows @flow={{this.flow}} />`);
        this.captured.instance.close({});
        assert.ok(true, 'closing without @onClose does not throw');
    });
});
