import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import { format } from 'date-fns';
import window from 'ember-window-mock';

export const SUSPEND_REASONS = ['Unpaid invoices', 'Abuse or spam', 'Terms of service violation', 'Security concern', 'Requested by the owner', 'Other'];
export const ARCHIVE_REASONS = ['Inactive organization', 'Requested by the owner', 'Duplicate organization', 'Abuse or spam', 'Other'];
export const LIMIT_REASONS = ['Temporary increase', 'Abuse or spam', 'Requested by the owner', 'Other'];
export const IMPERSONATE_REASONS = ['Support request', 'Bug report', 'Onboarding help', 'Billing question', 'Other'];

/**
 * The organization flows on `Admin::Flow` (FO1 suspend and restore, FO2 archive
 * and restore, FO3 limits, FO4 impersonate the owner) plus transfer
 * and cancel deletion. `@flow` is `{ id, organization, legacy }`: a legacy flow
 * runs against today's endpoint, without the 2FA re-confirm or the audit entry,
 * until core-api PR B is on the server.
 */
export default class AdminOrganizationsFlowsComponent extends Component {
    @service fetch;
    @service adminConfirm;
    @service adminCapabilities;
    @service notifications;
    @service session;
    @service router;
    @service adminImpersonation;

    @tracked reason = '';
    @tracked otherReason = '';
    @tracked note = '';
    @tracked signOut = true;
    @tracked emailOwner = true;
    @tracked minutes = 30;
    @tracked notifyUser = true;
    @tracked impact = null;
    @tracked members = [];
    @tracked newOwner = null;
    @tracked limits = [];
    @tracked limitDraft = {};

    constructor() {
        super(...arguments);
        this.prepare.perform();
    }

    get organization() {
        return this.args.flow.organization;
    }

    get id() {
        return this.args.flow.id;
    }

    get legacy() {
        return Boolean(this.args.flow.legacy);
    }

    get name() {
        return this.organization?.name;
    }

    get owner() {
        const owner = this.organization?.owner;
        return owner?.get ? { id: owner.get('id'), uuid: owner.get('uuid'), name: owner.get('name'), email: owner.get('email') } : owner;
    }

    get ownerId() {
        return this.owner?.uuid ?? this.owner?.id ?? this.organization?.owner_uuid;
    }

    get maskedOwnerEmail() {
        const email = this.impact?.owner_email ?? this.owner?.email;
        if (!email || email.includes('*')) return email ?? '—';
        const [local, domain] = email.split('@');
        return `${local.charAt(0)}***@${domain}`;
    }

    get finalReason() {
        return this.reason === 'Other' ? this.otherReason.trim() : this.reason;
    }

    get hasReason() {
        return Boolean(this.finalReason);
    }

    get members_count() {
        return this.impact?.members ?? this.organization?.users_count ?? 0;
    }

    get impactRows() {
        const impact = this.impact ?? {};
        if (this.id === 'archive') {
            return [
                { label: 'Members lose access now', value: this.members_count },
                { label: 'Navigator drivers signed out', value: impact.drivers ?? '—' },
                { label: 'API keys answer 403', value: impact.api_keys ?? 'all' },
                { label: 'Purged with a backup first', value: this.purgeDate },
            ];
        }
        return [
            { label: 'Members signed out, cannot sign in', value: this.signOut ? this.members_count : `${this.members_count} (kept signed in)` },
            { label: 'Navigator drivers signed out', value: impact.drivers ?? '—' },
            { label: 'API keys answer 403', value: this.legacy ? 'not on this server' : (impact.api_keys ?? 'all') },
            { label: 'Webhooks paused', value: this.legacy ? 'not on this server' : (impact.webhooks ?? 0) },
            { label: 'Scheduled tasks for the org skipped', value: this.legacy ? 'not on this server' : 'all' },
        ];
    }

    get purgeDate() {
        const date = new Date();
        date.setDate(date.getDate() + 30);
        return format(date, 'd MMM yyyy');
    }

    get title() {
        return {
            suspend: `Suspend ${this.name}`,
            unsuspend: `Restore ${this.name}`,
            archive: `Archive ${this.name}`,
            restore: `Restore ${this.name} from archive`,
            limits: `Limits for ${this.name}`,
            impersonate: `Impersonate the owner of ${this.name}`,
            transfer: `Transfer ownership of ${this.name}`,
            'cancel-deletion': `Cancel the deletion of ${this.name}`,
        }[this.id];
    }

    get icon() {
        return {
            suspend: 'pause',
            unsuspend: 'play',
            archive: 'box-archive',
            restore: 'box-open',
            limits: 'sliders',
            impersonate: 'right-to-bracket',
            transfer: 'crown',
            'cancel-deletion': 'rotate-left',
        }[this.id];
    }

    get tone() {
        return ['suspend', 'archive'].includes(this.id) ? 'critical' : this.id === 'impersonate' ? 'warn' : 'info';
    }

    get reasons() {
        return { archive: ARCHIVE_REASONS, impersonate: IMPERSONATE_REASONS, limits: LIMIT_REASONS }[this.id] ?? SUSPEND_REASONS;
    }

    get capability() {
        return { suspend: 'org_moderation', unsuspend: 'org_moderation', impersonate: 'impersonation' }[this.id] ?? 'org_moderation';
    }

    get submitText() {
        return {
            suspend: 'Suspend organization',
            unsuspend: 'Restore organization',
            archive: 'Archive organization',
            restore: 'Restore organization',
            limits: 'Save limits',
            impersonate: 'Start impersonating',
            transfer: 'Transfer ownership',
            'cancel-deletion': 'Cancel deletion',
        }[this.id];
    }

    get confirmNote() {
        return {
            suspend: 'Reversible: Restore on the sheet brings everything back; nothing is deleted.',
            archive: `Members lose access now. Everything is backed up and purged on ${this.purgeDate} unless restored before then.`,
            impersonate: 'You act as the owner. Every page you open is logged against this impersonation.',
            transfer: 'The new owner gets every owner permission at once.',
        }[this.id];
    }

    get restoreText() {
        return {
            unsuspend: `Members of ${this.name} can sign in again, API keys work and webhooks resume.`,
            restore: `${this.name} comes back as it was before archiving, and its purge is cancelled.`,
            'cancel-deletion': `The scheduled deletion of ${this.name} is cleared. It stays active.`,
        }[this.id];
    }

    get canContinue() {
        if (this.id === 'transfer') return Boolean(this.newOwner);
        if (['unsuspend', 'restore', 'cancel-deletion'].includes(this.id)) return true;
        if (this.id === 'limits') return this.hasReason && Object.keys(this.limitDraft).length > 0;
        return this.hasReason;
    }

    get candidates() {
        return this.members.filter((member) => (member.uuid ?? member.id) !== this.ownerId);
    }

    @task *prepare() {
        const uuid = this.organization?.uuid;
        if (['suspend', 'archive'].includes(this.id) && this.adminCapabilities.has('org_moderation')) {
            try {
                const { impact } = yield this.fetch.get(`admin/organizations/${uuid}/impact`, { action: this.id });
                this.impact = impact;
            } catch {
                this.impact = null;
            }
        } else if (['suspend', 'archive'].includes(this.id)) {
            try {
                const { usage } = yield this.fetch.get(`companies/${uuid}/usage`);
                this.impact = { members: usage?.users_count, drivers: usage?.drivers_count };
            } catch {
                this.impact = null;
            }
        }
        if (this.id === 'transfer') {
            try {
                const { users } = yield this.fetch.get(`companies/${this.organization.public_id}/users`, { limit: 500, paginate: 1 });
                this.members = users ?? [];
            } catch {
                this.members = [];
            }
        }
        if (this.id === 'limits') {
            try {
                const { limits } = yield this.fetch.get(`admin/organizations/${uuid}/limits`);
                this.limits = limits ?? [];
            } catch {
                this.limits = [];
            }
        }
    }

    @action setReason(event) {
        this.reason = event.target.value;
    }

    @action setField(field, event) {
        this[field] = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    }

    @action setToggle(field, value) {
        this[field] = value;
    }

    @action setMinutes(event) {
        this.minutes = Number(event.target.value);
    }

    @action setNewOwner(event) {
        this.newOwner = this.candidates.find((member) => (member.uuid ?? member.id) === event.target.value) ?? null;
    }

    @action setLimit(limit, event) {
        const raw = event.target.value.trim();
        const draft = { ...this.limitDraft };
        const value = raw === '' ? null : Number(raw);
        if (value === limit.limit || (raw === '' && limit.limit === null)) {
            delete draft[limit.key];
        } else {
            draft[limit.key] = value;
        }
        this.limitDraft = draft;
    }

    /** Runs the action; the token is the admin's 2FA confirm token (null for a legacy flow). */
    @action async submit(token) {
        const uuid = this.organization.uuid;
        const options = { headers: this.adminConfirm.headers(token), rawError: true };
        const at = format(new Date(), 'd MMM HH:mm');
        const unwrap = (error) => {
            throw new Error(error?.errors?.[0] ?? error?.message ?? 'This could not be done.');
        };
        try {
            switch (this.id) {
                case 'suspend':
                    if (this.legacy) {
                        await this.fetch.patch(`companies/${uuid}/status`, { status: 'suspended' });
                        return { title: `${this.name} suspended`, lines: [{ label: 'Suspended', value: at }], legacy: true };
                    } else {
                        const response = await this.fetch.post(
                            `admin/organizations/${uuid}/suspend`,
                            { reason: this.finalReason, note: this.note || null, sign_out_members: this.signOut, email_owner: this.emailOwner },
                            options
                        );
                        return {
                            title: `${this.name} suspended`,
                            lines: [
                                { label: 'Members signed out', value: this.signOut ? this.members_count : 'No' },
                                { label: 'Owner emailed', value: this.emailOwner ? at : 'No' },
                                { label: 'API keys', value: `403 since ${format(new Date(), 'HH:mm')}` },
                            ],
                            audit: response?.audit_log,
                        };
                    }
                case 'unsuspend':
                    if (this.legacy) {
                        await this.fetch.patch(`companies/${uuid}/status`, { status: 'active' });
                        return { title: `${this.name} restored`, lines: [{ label: 'Active again', value: at }], legacy: true };
                    } else {
                        const response = await this.fetch.post(`admin/organizations/${uuid}/unsuspend`, { reason: this.finalReason || null }, options);
                        return { title: `${this.name} restored`, lines: [{ label: 'Active again', value: at }], audit: response?.audit_log };
                    }
                case 'archive': {
                    const response = await this.fetch.post(
                        `admin/organizations/${uuid}/archive`,
                        { reason: this.finalReason, note: this.note || null, email_owner: this.emailOwner },
                        options
                    );
                    return {
                        title: `${this.name} archived`,
                        lines: [
                            { label: 'Purge', value: response?.organization?.purge_at ? format(new Date(response.organization.purge_at), 'd MMM yyyy') : this.purgeDate },
                            { label: 'Owner emailed', value: this.emailOwner ? at : 'No' },
                        ],
                        audit: response?.audit_log,
                    };
                }
                case 'restore': {
                    const response = await this.fetch.post(`admin/organizations/${uuid}/restore`, { reason: this.finalReason || null }, options);
                    return { title: `${this.name} restored from archive`, lines: [{ label: 'Active again', value: at }], audit: response?.audit_log };
                }
                case 'cancel-deletion': {
                    const response = await this.fetch.post(`admin/organizations/${uuid}/cancel-deletion`, { reason: this.finalReason || 'Cancelled by an admin' }, options);
                    return { title: `Deletion of ${this.name} cancelled`, lines: [{ label: 'Schedule cleared', value: at }], audit: response?.audit_log };
                }
                case 'limits': {
                    const response = await this.fetch.put(`admin/organizations/${uuid}/limits`, { limits: this.limitDraft, reason: this.finalReason, email_owner: this.emailOwner }, options);
                    return {
                        title: `Limits of ${this.name} changed`,
                        lines: Object.entries(this.limitDraft).map(([key, value]) => ({ label: key, value: value ?? 'No limit' })),
                        audit: response?.audit_log,
                    };
                }
                case 'transfer': {
                    const newOwner = this.newOwner;
                    await this.fetch.post(`companies/${uuid}/transfer-ownership`, { newOwner: newOwner.uuid ?? newOwner.id });
                    return { title: `${newOwner.name} now owns ${this.name}`, lines: [{ label: 'Previous owner', value: this.owner?.name ?? '—' }] };
                }
                case 'impersonate':
                    return await this.impersonate(token);
            }
        } catch (error) {
            unwrap(error);
        }
    }

    async impersonate(token) {
        let response;
        if (this.legacy) {
            response = await this.fetch.post('auth/impersonate', { user: this.ownerId });
        } else {
            response = await this.fetch.post(
                'admin/impersonations',
                { user: this.ownerId, reason: this.finalReason, minutes: this.minutes, notify_user: this.notifyUser, company: this.organization.uuid },
                { headers: this.adminConfirm.headers(token), rawError: true }
            );
        }
        if (this.legacy) {
            await this.router.transitionTo('console');
            this.session.manuallyAuthenticate(response.token);
            window.location.reload();
        } else {
            await this.adminImpersonation.begin(response.token, { name: this.owner?.name, expiresAt: response.impersonation?.expires_at });
        }
        return { title: `Impersonating ${this.owner?.name}`, lines: [] };
    }

    @action close(result) {
        this.args.onClose?.(result);
    }
}
