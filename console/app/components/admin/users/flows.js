import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { format } from 'date-fns';
import window from 'ember-window-mock';
import { mask } from './sheet';

export const USER_REASONS = {
    suspend: ['Abuse or spam', 'Security concern', 'Terms of service violation', 'Requested by the organization', 'Other'],
    'two-fa': ['Lost their device', 'Changed phone number', 'Locked out', 'Other'],
    sessions: ['Lost or stolen device', 'Security concern', 'Left the organization', 'Other'],
    'grant-admin': ['Joining the operations team', 'Temporary support access', 'Other'],
    'revoke-admin': ['Left the team', 'No longer needs access', 'Security concern', 'Other'],
    impersonate: ['Support request', 'Bug report', 'Onboarding help', 'Other'],
    password: ['Locked out', 'Requested by the user', 'Security concern', 'Other'],
    unsuspend: ['Resolved', 'Suspended in error', 'Other'],
};

export const IDENTITY_CHECKS = ['Video call with photo ID', 'Call to the phone on file', 'Confirmed by the organization owner', 'Other'];

const CAPABILITY = {
    suspend: 'user_moderation',
    unsuspend: 'user_moderation',
    'two-fa': 'user_two_fa_reset',
    sessions: 'user_sessions',
    'grant-admin': 'user_admin_grant',
    'revoke-admin': 'user_admin_grant',
    impersonate: 'impersonation',
    verify: 'user_verify',
    password: 'user_password_reset',
};

/**
 * FU1–FU8 on `Admin::Flow`: suspend (account or membership), reset 2FA, revoke
 * sessions, grant and revoke admin, impersonate, verify email or phone, reset
 * password (core-api #359). Impersonate and verify have a legacy path for a
 * server without it.
 */
export default class AdminUsersFlowsComponent extends Component {
    @service fetch;
    @service adminConfirm;
    @service adminCapabilities;
    @service adminImpersonation;
    @service session;
    @service router;

    @tracked reason = '';
    @tracked otherReason = '';
    @tracked note = '';
    @tracked scope = 'account';
    @tracked notifyUser = true;
    @tracked signOut = true;
    @tracked identityCheck = '';
    @tracked expires = '';
    @tracked minutes = 30;
    @tracked channel = 'email';
    @tracked verifyMode = 'send';
    @tracked passwordMode = 'link';

    get flow() {
        return this.args.flow;
    }

    get id() {
        return this.flow.id;
    }

    get user() {
        return this.flow.user ?? this.flow.users?.[0] ?? {};
    }

    /** Bulk from the Members tab: the same flow for several people at once (revoke sessions, suspend). */
    get users() {
        return this.flow.users ?? null;
    }

    get organization() {
        return this.flow.organization;
    }

    get name() {
        if (this.users?.length > 1) return `${this.users.length} members`;
        return this.user.name ?? 'this user';
    }

    get legacy() {
        return Boolean(this.flow.isLegacy ?? this.flow.legacy) || !this.adminCapabilities.has(CAPABILITY[this.id]);
    }

    get reasons() {
        return USER_REASONS[this.id] ?? [];
    }

    get identityChecks() {
        return IDENTITY_CHECKS;
    }

    get finalReason() {
        return this.reason === 'Other' ? this.otherReason.trim() : this.reason;
    }

    get maskedEmail() {
        return mask(this.user.email) ?? '—';
    }

    get title() {
        return {
            suspend: `Suspend ${this.name}`,
            unsuspend: `Unsuspend ${this.name}`,
            'two-fa': `Reset two-factor for ${this.name}`,
            sessions: this.flow.session ? `Revoke ${this.flow.session.name}` : `Revoke the sessions of ${this.name}`,
            'grant-admin': `Make ${this.name} a system admin`,
            'revoke-admin': `Revoke system admin from ${this.name}`,
            impersonate: `Impersonate ${this.name}`,
            verify: `Verify ${this.name}`,
            password: `Reset the password of ${this.name}`,
        }[this.id];
    }

    get icon() {
        return {
            suspend: 'pause',
            unsuspend: 'play',
            'two-fa': 'shield-halved',
            sessions: 'right-from-bracket',
            'grant-admin': 'user-shield',
            'revoke-admin': 'user-slash',
            impersonate: 'right-to-bracket',
            verify: 'circle-check',
            password: 'key',
        }[this.id];
    }

    get tone() {
        return ['suspend', 'revoke-admin', 'two-fa'].includes(this.id) ? 'critical' : ['impersonate', 'grant-admin'].includes(this.id) ? 'warn' : 'info';
    }

    get submitText() {
        return {
            suspend: 'Suspend',
            unsuspend: 'Unsuspend',
            'two-fa': 'Reset two-factor',
            sessions: this.flow.session ? 'Revoke' : 'Revoke all',
            'grant-admin': 'Grant system admin',
            'revoke-admin': 'Revoke system admin',
            impersonate: 'Start impersonating',
            verify: this.verifyMode === 'send' ? 'Send verification' : 'Mark verified',
            password: this.passwordMode === 'link' ? 'Send reset link' : 'Set one-time password',
        }[this.id];
    }

    /** Destructive steps also ask for a typed confirmation. */
    get phrase() {
        if (this.users?.length > 1) return this.id === 'suspend' ? `suspend ${this.users.length}` : null;
        return ['suspend', 'revoke-admin', 'grant-admin', 'two-fa'].includes(this.id) ? this.name : null;
    }

    get hasPreview() {
        return ['suspend', 'grant-admin', 'revoke-admin', 'impersonate', 'two-fa', 'sessions'].includes(this.id);
    }

    get canContinue() {
        if (this.id === 'verify') return true;
        if (this.id === 'two-fa') return Boolean(this.finalReason && this.identityCheck);
        if (this.id === 'unsuspend') return true;
        if (this.id === 'impersonate' && this.legacy) return true;
        return Boolean(this.finalReason);
    }

    get confirmNote() {
        return {
            suspend:
                this.scope === 'account'
                    ? `${this.name} cannot sign in to any organization until unsuspended.`
                    : `${this.name} loses access to ${this.organization?.name} only; other memberships are untouched.`,
            'grant-admin': 'Full access to every organization on this instance, including this page. Activation waits until their 2FA is on.',
            'revoke-admin': `${this.name} keeps their organization memberships and loses System admin at once.`,
            'two-fa': `${this.name} signs in with a password only and is asked to set up two-factor again.`,
            impersonate: 'You act as this person. Every page you open is logged against this impersonation.',
        }[this.id];
    }

    get previewRows() {
        const user = this.user;
        switch (this.id) {
            case 'suspend':
                return [
                    { label: 'Scope', value: this.scope === 'account' ? 'Account · every organization' : `Membership · ${this.organization?.name}` },
                    { label: 'Signed out now', value: this.signOut ? 'Every session and device' : 'No' },
                    { label: 'Email to the user', value: this.notifyUser ? this.maskedEmail : 'No' },
                ];
            case 'grant-admin':
                return [
                    { label: 'Access', value: 'Every organization, System admin' },
                    { label: 'Expires', value: this.expires ? format(new Date(this.expires), 'd MMM yyyy') : 'Never' },
                    { label: 'Two-factor', value: user.two_fa_enabled ? 'On' : 'Off · activation waits' },
                ];
            case 'revoke-admin':
                return [
                    { label: 'Returns to', value: 'Their previous user type' },
                    { label: 'Sessions', value: 'Admin pages close on the next request' },
                ];
            case 'two-fa':
                return [
                    { label: 'Identity checked by', value: this.identityCheck },
                    { label: 'Ends sessions', value: this.signOut ? 'Yes' : 'No' },
                    { label: 'Email to the user', value: this.notifyUser ? this.maskedEmail : 'No' },
                ];
            case 'sessions':
                return [
                    { label: 'Revoked', value: this.flow.session ? `${this.flow.session.name} (${this.flow.session.where})` : 'Every console session, API token and device' },
                    { label: 'Next sign-in', value: 'Password and two-factor' },
                ];
            case 'impersonate':
                return [
                    { label: 'Signed in as', value: this.name },
                    { label: 'Organization', value: this.organization?.name ?? user.primary_organization?.name ?? '—' },
                    { label: 'Ends after', value: this.legacy ? 'Until you end it' : `${this.minutes} minutes` },
                    { label: 'Logged in the audit log', value: this.legacy ? 'No' : 'Yes' },
                ];
        }
        return [];
    }

    get canVerifyPhone() {
        return Boolean(this.user.phone) && !this.user.phone_verified_at;
    }

    @action setReason(event) {
        this.reason = event.target.value;
    }

    @action setField(field, event) {
        this[field] = event.target.value;
    }

    @action setChoice(field, value) {
        this[field] = value;
    }

    @action setToggle(field, value) {
        this[field] = value;
    }

    @action async submit(token) {
        if (this.users?.length > 1) {
            return this.submitEach(token);
        }
        return this.submitOne(token, this.user);
    }

    /** One confirm token covers the batch; each person is its own request and audit entry. */
    async submitEach(token) {
        const lines = [];
        let done = 0;
        for (const user of this.users) {
            try {
                await this.submitOne(token, user);
                done += 1;
            } catch (error) {
                lines.push({ label: user.name, value: error.message });
            }
        }
        if (done === 0) {
            throw new Error(lines[0]?.value ?? 'This could not be done.');
        }
        const verb = this.id === 'suspend' ? 'suspended' : 'signed out everywhere';
        return { title: `${done} of ${this.users.length} members ${verb}`, lines, audit: { id: `${done} entries` } };
    }

    async submitOne(token, user) {
        const key = user.uuid ?? user.id;
        const options = { headers: this.adminConfirm.headers(token), rawError: true };
        const at = format(new Date(), 'd MMM HH:mm');
        const post = (path, body) => this.fetch.post(`admin/users/${key}/${path}`, body, options);
        try {
            let response;
            switch (this.id) {
                case 'suspend':
                    response = await post('suspend', {
                        scope: this.scope,
                        company: this.scope === 'membership' ? this.organization?.uuid : undefined,
                        reason: this.finalReason,
                        note: this.note || null,
                        sign_out: this.signOut,
                        email_user: this.notifyUser,
                    });
                    return { title: `${this.name} suspended`, lines: [{ label: 'Suspended', value: at }], audit: response?.audit_log };
                case 'unsuspend':
                    response = await post('unsuspend', {
                        scope: this.scope,
                        company: this.scope === 'membership' ? this.organization?.uuid : undefined,
                        reason: this.finalReason || 'Resolved',
                    });
                    return { title: `${this.name} can sign in again`, lines: [], audit: response?.audit_log };
                case 'two-fa':
                    response = await post('two-fa/reset', { reason: this.finalReason, identity_check: this.identityCheck, email_user: this.notifyUser, end_sessions: this.signOut });
                    return { title: `Two-factor reset for ${this.name}`, lines: [{ label: 'Reset', value: at }], audit: response?.audit_log };
                case 'sessions':
                    response = await post('sessions/revoke', this.flow.session ? { ids: [this.flow.session.id], reason: this.finalReason } : { all: true, reason: this.finalReason });
                    return {
                        title: `Sessions of ${this.name} revoked`,
                        lines: [
                            { label: 'Tokens', value: response?.revoked?.tokens ?? 0 },
                            { label: 'Devices', value: response?.revoked?.devices ?? 0 },
                        ],
                        audit: response?.audit_log,
                    };
                case 'grant-admin':
                    response = await post('admin/grant', { reason: this.finalReason, expires_at: this.expires || null, notify_admins: true });
                    return { title: `${this.name} is a system admin`, lines: [{ label: 'Expires', value: this.expires || 'Never' }], audit: response?.audit_log };
                case 'revoke-admin':
                    response = await post('admin/revoke', { reason: this.finalReason });
                    return { title: `${this.name} is no longer a system admin`, lines: [], audit: response?.audit_log };
                case 'verify':
                    if (this.legacy) {
                        await this.fetch.patch(`companies/${this.organization.uuid}/users/${key}/verify`);
                        return { title: `${this.name} marked verified`, lines: [], legacy: true };
                    }
                    response = await this.fetch.post(`admin/users/${key}/verify`, { channel: this.channel, mode: this.verifyMode, evidence: this.note || null }, { rawError: true });
                    return {
                        title: this.verifyMode === 'send' ? `Verification sent to ${this.name}` : `${this.name} marked verified`,
                        lines: [{ label: this.channel === 'email' ? 'Email' : 'Phone', value: this.verifyMode === 'send' ? `Sent ${at}` : `Verified ${at}` }],
                        audit: response?.audit_log,
                    };
                case 'password':
                    response = await post('password/reset', { mode: this.passwordMode, sign_out: this.signOut, reason: this.finalReason });
                    return {
                        title: this.passwordMode === 'link' ? 'Reset link sent' : 'One-time password set',
                        lines: this.passwordMode === 'link' ? [{ label: 'Sent to', value: response?.sent_to ?? this.maskedEmail }] : [],
                        secret: response?.one_time_password,
                        audit: response?.audit_log,
                    };
                case 'impersonate':
                    return await this.impersonate(token);
            }
        } catch (error) {
            throw new Error(error?.errors?.[0] ?? error?.message ?? 'This could not be done.');
        }
    }

    async impersonate(token) {
        const key = this.user.uuid ?? this.user.id;
        if (this.legacy) {
            const { token: sessionToken } = await this.fetch.post('auth/impersonate', { user: key });
            await this.router.transitionTo('console');
            this.session.manuallyAuthenticate(sessionToken);
            window.location.reload();
        } else {
            const response = await this.fetch.post(
                'admin/impersonations',
                { user: key, reason: this.finalReason, minutes: this.minutes, notify_user: this.notifyUser, company: this.organization?.uuid },
                { headers: this.adminConfirm.headers(token), rawError: true }
            );
            await this.adminImpersonation.begin(response.token, { name: this.name, expiresAt: response.impersonation?.expires_at });
        }
        return { title: `Impersonating ${this.name}`, lines: [] };
    }

    @action close(result) {
        this.args.onClose?.(result);
    }
}
