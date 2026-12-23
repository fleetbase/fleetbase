import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import { format, isValid, parseISO } from 'date-fns';
import { userStatus, userActions, isAdminUser, hasTwoFa } from '../../../utils/admin/user-actions';

export const USER_TABS = [
    { id: 'profile', label: 'Profile' },
    { id: 'security', label: 'Security' },
    { id: 'organizations', label: 'Organizations' },
    { id: 'activity', label: 'Activity' },
];

export function day(value) {
    if (!value) return null;
    const date = value instanceof Date ? value : parseISO(String(value));
    return isValid(date) ? format(date, 'd MMM yyyy') : null;
}

export function mask(email) {
    if (!email || email.includes('*')) return email ?? null;
    const [local, domain] = email.split('@');
    return domain ? `${local.charAt(0)}***@${domain}` : email;
}

/**
 * U1–U4: one person's sheet — profile, security, organizations and activity,
 * with Impersonate and Moderate in the header. Stacks on the organization
 * sheet (`@organization`, `@stackIndex` 1) or opens from Users on its own.
 * Reads `admin/users/{id}` (core-api #359); without it, the member as the
 * organization lists them.
 */
export default class AdminUsersSheetComponent extends Component {
    @service fetch;
    @service adminCapabilities;
    @tracked user = null;
    @tracked tab = 'profile';
    @tracked failed = false;
    @tracked flow = null;

    constructor() {
        super(...arguments);
        this.load.perform();
    }

    get tabs() {
        return USER_TABS.map((tab) => ({ ...tab, isActive: tab.id === this.tab }));
    }

    get status() {
        return userStatus(this.user);
    }

    get isAdmin() {
        return isAdminUser(this.user);
    }

    get twoFa() {
        return hasTwoFa(this.user);
    }

    get moderationActions() {
        return userActions(this.user, this.adminCapabilities).filter((item) => item.id !== 'impersonate');
    }

    get impersonateAction() {
        return userActions(this.user, this.adminCapabilities).find((item) => item.id === 'impersonate');
    }

    get role() {
        const organization = this.args.organization;
        if (organization && (organization.owner_uuid === this.user?.uuid || organization.owner_uuid === this.user?.id)) return 'Owner';
        return this.user?.role_name ?? this.user?.role?.name ?? (this.isAdmin ? 'Admin' : null);
    }

    /** "o***@passenger-dev.test · +1 555 019••• · Owner" */
    get meta() {
        return [mask(this.user?.email), this.user?.phone, this.role].filter(Boolean).join(' · ');
    }

    /** "Suspended 17 Dec by Ron · Abuse: fake orders" */
    get suspendedLine() {
        const user = this.user ?? {};
        const suspension = user.suspension ?? {};
        const when = day(suspension.at ?? user.suspended_at);
        const by = suspension.by?.name ?? suspension.by;
        const reason = suspension.reason ?? user.status_reason;
        return (
            [['Suspended', when ? when.replace(/ \d{4}$/, '') : null, by ? `by ${by}` : null].filter(Boolean).join(' '), reason].filter(Boolean).join(' · ') +
            ' · sign-in is blocked in every organization'
        );
    }

    get context() {
        return { user: this.user, organization: this.args.organization, reload: () => this.load.perform() };
    }

    @task *load() {
        const id = this.args.id;
        if (this.adminCapabilities.has('user_directory')) {
            try {
                const { user } = yield this.fetch.get(`admin/users/${id}`);
                this.user = user;
                this.failed = false;
                return;
            } catch {
                // Fall through to the organization's member list.
            }
        }
        if (this.args.organization) {
            try {
                const { users } = yield this.fetch.get(`companies/${this.args.organization.public_id}/users`, { limit: 500, paginate: 1 });
                this.user = (users ?? []).find((user) => [user.public_id, user.id, user.uuid].includes(id)) ?? null;
                this.failed = !this.user;
                return;
            } catch {
                // Below.
            }
        }
        this.failed = true;
    }

    @action setTab(tab) {
        this.tab = tab.id;
    }

    @action run(item) {
        if (item.disabled) return;
        this.flow = { id: item.id, user: this.user, organization: this.args.organization, legacy: item.isLegacy, session: item.session ?? null };
    }

    @action closeFlow(result) {
        this.flow = null;
        if (result) {
            this.load.perform();
            this.args.onChanged?.();
        }
    }
}
