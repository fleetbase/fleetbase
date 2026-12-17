import ConfigureOauthComponent from '../../configure/oauth';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';

const DEFAULT_POLICY = {
    admin_two_fa_required: true,
    admin_two_fa_grace_days: 7,
    session_lifetime_minutes: null,
    impersonation: { enabled: true, default_minutes: 30, max_minutes: 60, reason_required: true, notify_user: true, read_only_account: true },
};

const DAY = 1440;

/** "389000755137-rj7p….apps.googleusercontent.com": a long value with its middle left out. */
function shorten(value, head = 17, tail = 27) {
    const text = String(value ?? '');
    return text.length > head + tail + 1 ? `${text.slice(0, head)}…${text.slice(-tail)}` : text;
}

/**
 * Security › Sign-in and 2FA (SA1): social sign-in providers as rows (status,
 * toggle, Edit in a sheet, Test sign-in), the two-factor policy, and sessions
 * and impersonation. Every change waits in one save bar that names it.
 *
 * Providers keep `Configure::Oauth`'s state and rules (this extends it): a
 * provider can be switched on only once its credentials pass a check, and a
 * secret left blank keeps the saved one. The two-factor policy is
 * `two-fa/config`; the admin 2FA requirement, session lifetime and
 * impersonation are `admin/security-policy` (core-api PR A), shown disabled
 * until the server has `security_policy`.
 */
export default class AdminPagesSignInComponent extends ConfigureOauthComponent {
    @service adminCapabilities;

    @tracked editing = null;
    @tracked oauthSaved = '';
    @tracked twoFa = {};
    @tracked twoFaSaved = {};
    @tracked policy = null;
    @tracked policySaved = null;
    @tracked tested = false;

    constructor() {
        super(...arguments);
        document.addEventListener('keydown', this.saveShortcut);
    }

    willDestroy() {
        super.willDestroy(...arguments);
        document.removeEventListener('keydown', this.saveShortcut);
    }

    /** ⌘S / Ctrl+S saves what the bar lists. */
    saveShortcut = (event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === 's' && this.changes.length && !this.saveAll.isRunning) {
            event.preventDefault();
            this.saveAll.perform();
        }
    };

    get hasPolicy() {
        return this.adminCapabilities.has('security_policy');
    }

    get policyNote() {
        return this.adminCapabilities.note('security_policy');
    }

    get isBusy() {
        return this.load.isRunning || this.saveAll.isRunning;
    }

    /** One row per provider: what it signs in with, its state and whether it can be switched on. */
    get providerRows() {
        return this.providers.map((provider) => {
            const values = this.values[provider.id] ?? {};
            const secrets = this.secretStatus[provider.id] ?? {};
            const result = this.testResults[provider.id];
            const enabled = values.enabled === true;
            const secret = Object.entries(secrets).find(([, status]) => status?.configured);
            const parts = [];

            if (values.tenant) {
                parts.push(`Tenant ${values.tenant}`);
            } else if (values.client_id) {
                parts.push(shorten(values.client_id));
            }
            if (values.team_id) {
                parts.push(`team ${values.team_id}`);
            } else if (secret) {
                parts.push(`secret ${secret[1].hint ?? '••••'}`);
            }

            let status = enabled ? { tone: 'ok', label: 'On' } : { tone: 'neutral', label: values.client_id ? 'Off' : 'Not set up' };
            if (result) {
                status = result.verified ? { tone: 'ok', label: 'Tested' } : { tone: 'critical', label: 'Failed' };
            }

            return {
                provider,
                enabled,
                status,
                result,
                summary: parts.join(' · ') || 'No credentials yet',
                canToggle: this.canToggleProvider(provider.id),
                toggleNote: this.toggleHelp(provider),
            };
        });
    }

    get editingRow() {
        return this.providerRows.find((row) => row.provider.id === this.editing) ?? null;
    }

    get methodOptions() {
        return [
            { value: 'email', label: 'Email', icon: 'envelope' },
            { value: 'sms', label: 'SMS', icon: 'comment-sms' },
        ];
    }

    get impersonationSummary() {
        const imp = this.policy?.impersonation ?? DEFAULT_POLICY.impersonation;
        if (!imp.enabled) {
            return 'Off · nobody can sign in as another user';
        }
        return [imp.reason_required ? 'Reason required' : 'No reason asked', `15 to ${imp.max_minutes ?? 60} min`, 'banner', imp.notify_user ? 'user told' : 'user not told', 'logged'].join(
            ' · '
        );
    }

    get adminTwoFaSub() {
        const required = (this.policy ?? DEFAULT_POLICY).admin_two_fa_required;
        return required ? 'On · admins without 2FA lose admin pages after the grace period' : 'Off · admins choose for themselves';
    }

    get sessionDays() {
        const minutes = this.policy?.session_lifetime_minutes;
        return minutes ? Math.round(minutes / DAY) : '';
    }

    /** What has changed, by name, for the save bar. */
    get changes() {
        const changes = [];
        const saved = this.oauthSaved ? JSON.parse(this.oauthSaved) : null;

        if (saved) {
            const current = this.serialize();
            for (const provider of this.providers) {
                if (JSON.stringify(current.providers[provider.id]) !== JSON.stringify(saved.providers?.[provider.id])) {
                    changes.push({ area: 'oauth', label: provider.label });
                }
            }
            if (current.enabled !== saved.enabled || current.allow_registration !== saved.allow_registration || current.auto_link !== saved.auto_link) {
                changes.push({ area: 'oauth', label: 'Sign-in options' });
            }
        }

        const twoFaLabels = { enabled: 'Two-factor sign-in', enforced: 'Require 2FA for everyone', method: '2FA method' };
        for (const key of Object.keys(twoFaLabels)) {
            if ((this.twoFa[key] ?? null) !== (this.twoFaSaved[key] ?? null)) {
                changes.push({ area: 'twoFa', label: twoFaLabels[key] });
            }
        }

        if (this.policy && this.policySaved) {
            const policyLabels = {
                admin_two_fa_required: 'Require 2FA for admins',
                admin_two_fa_grace_days: 'Admin grace period',
                session_lifetime_minutes: 'Session lifetime',
                impersonation: 'Impersonation',
            };
            for (const key of Object.keys(policyLabels)) {
                if (JSON.stringify(this.policy[key] ?? null) !== JSON.stringify(this.policySaved[key] ?? null)) {
                    changes.push({ area: 'policy', label: policyLabels[key] });
                }
            }
        }

        return changes;
    }

    get summary() {
        const changes = this.changes;
        return `${changes.length} unsaved · ${changes.map((change) => change.label).join(', ')}`;
    }

    snapshotOauth() {
        this.oauthSaved = JSON.stringify(this.serialize());
    }

    @task *load() {
        const [oauth, twoFa, policy] = yield Promise.all([
            this.fetch.get('settings/oauth-config').catch((error) => {
                this.notifications.serverError(error);
                return null;
            }),
            this.fetch.get('two-fa/config').catch(() => null),
            this.adminCapabilities.load().then(() => (this.hasPolicy ? this.fetch.get('admin/security-policy').catch(() => null) : null)),
        ]);

        if (oauth) {
            this.applyConfig(oauth);
            this.snapshotOauth();
        }
        this.twoFa = { ...(twoFa ?? {}) };
        this.twoFaSaved = { ...this.twoFa };
        this.policy = policy?.policy ? JSON.parse(JSON.stringify(policy.policy)) : null;
        this.policySaved = policy?.policy ? JSON.parse(JSON.stringify(policy.policy)) : null;
    }

    @task *saveAll() {
        const areas = new Set(this.changes.map((change) => change.area));
        const saved = [];

        try {
            if (areas.has('oauth')) {
                const payload = yield this.fetch.post('settings/oauth-config', this.serialize());
                this.applyConfig(payload);
                this.testResults = {};
                this.snapshotOauth();
                saved.push('sign-in providers');
            }
            if (areas.has('twoFa')) {
                yield this.fetch.post('two-fa/config', { twoFaSettings: this.twoFa });
                this.twoFaSaved = { ...this.twoFa };
                saved.push('two-factor policy');
            }
            if (areas.has('policy')) {
                const response = yield this.fetch.put('admin/security-policy', this.policy);
                const policy = response?.policy ?? this.policy;
                this.policy = JSON.parse(JSON.stringify(policy));
                this.policySaved = JSON.parse(JSON.stringify(policy));
                saved.push('security policy');
            }
            this.notifications.success(`Saved the ${saved.join(', ')}.`);
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    /** Ask each provider with credentials whether it accepts them. */
    @task *testAll() {
        for (const row of this.providerRows) {
            if (row.provider && (this.values[row.provider.id]?.client_id || row.enabled)) {
                yield this.test.perform(row.provider.id);
            }
        }
        this.tested = true;
    }

    @action discard() {
        if (this.oauthSaved) {
            const saved = JSON.parse(this.oauthSaved);
            const values = { ...this.values };
            for (const provider of this.providers) {
                const stored = saved.providers?.[provider.id] ?? {};
                values[provider.id] = { ...values[provider.id], ...stored, enabled: stored.enabled === true };
                for (const field of this.fieldsFor(provider)) {
                    if (field.secret) {
                        values[provider.id][field.key] = '';
                    }
                }
            }
            this.values = values;
            this.enabled = saved.enabled;
            this.allowRegistration = saved.allow_registration;
            this.autoLink = saved.auto_link;
            this.testResults = {};
        }
        this.twoFa = { ...this.twoFaSaved };
        this.policy = this.policySaved ? JSON.parse(JSON.stringify(this.policySaved)) : null;
    }

    @action edit(providerId) {
        this.editing = providerId;
    }

    @action closeEditor() {
        this.editing = null;
    }

    @action setTwoFa(key, value) {
        this.twoFa = { ...this.twoFa, [key]: value };
    }

    @action setPolicy(key, value) {
        this.policy = { ...this.policy, [key]: value };
    }

    @action setPolicyNumber(key, event) {
        const value = parseInt(event.target.value, 10);
        this.setPolicy(key, Number.isNaN(value) ? null : value);
    }

    @action setSessionDays(event) {
        const days = parseInt(event.target.value, 10);
        this.setPolicy('session_lifetime_minutes', Number.isNaN(days) || days < 1 ? null : days * DAY);
    }

    @action setImpersonation(key, value) {
        this.policy = { ...this.policy, impersonation: { ...(this.policy?.impersonation ?? {}), [key]: value } };
    }

    @action setImpersonationNumber(key, event) {
        const value = parseInt(event.target.value, 10);
        this.setImpersonation(key, Number.isNaN(value) ? null : value);
    }

    @action copy(value) {
        navigator.clipboard?.writeText(value ?? '');
        this.notifications.success('Copied.');
    }
}
