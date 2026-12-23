import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task, timeout } from 'ember-concurrency';

export const MEMBER_VIEWS = [
    { id: 'all', label: 'All' },
    { id: 'staff', label: 'Staff' },
    { id: 'customers', label: 'Customers' },
    { id: 'unverified', label: 'Unverified' },
    { id: 'suspended', label: 'Suspended' },
];

function isCustomer(user) {
    return user.type === 'customer' || user.role_name === 'Customer' || user.role?.name === 'Customer';
}

/** What a member's status reads as: null is "Not activated", not "Pending". */
export function memberStatus(user) {
    const status = user?.status ?? null;
    if (status === 'active') return { label: 'Active', tone: 'ok' };
    if (status === 'suspended' || status === 'inactive') return { label: 'Suspended', tone: 'critical' };
    return { label: 'Not activated', tone: 'neutral' };
}

/**
 * OS2: every member with role, status and verification on one line. A row
 * opens the user sheet on top; bulk actions cover the common cases.
 */
export default class AdminOrganizationsSheetMembersComponent extends Component {
    @service fetch;
    @service adminCapabilities;
    @service notifications;
    @tracked users = [];
    @tracked flow = null;
    @tracked view = 'all';
    @tracked query = '';
    @tracked selected = [];
    @tracked failed = false;

    views = MEMBER_VIEWS;

    constructor() {
        super(...arguments);
        this.load.perform();
    }

    get rows() {
        return this.users.map((user) => {
            const status = memberStatus(user);
            return {
                user,
                id: user.public_id ?? user.id,
                name: user.name,
                role:
                    user.id === this.args.organization?.owner_uuid || user.uuid === this.args.organization?.owner_uuid
                        ? 'Owner'
                        : (user.role_name ?? user.role?.name ?? (isCustomer(user) ? 'Customer' : 'Member')),
                status,
                email: user.email_verified_at ? 'Verified' : 'Unverified',
                emailVerified: Boolean(user.email_verified_at),
                phone: user.phone ? (user.phone_verified_at ? 'Verified' : 'Unverified') : '—',
                phoneVerified: Boolean(user.phone_verified_at),
                twoFa: user.two_factor_enabled || user.meta?.two_factor_enabled ? 'On' : 'Off',
                isCustomer: isCustomer(user),
                isSelected: this.selected.includes(user.public_id ?? user.id),
            };
        });
    }

    get counts() {
        const rows = this.rows;
        return {
            all: rows.length,
            staff: rows.filter((row) => !row.isCustomer).length,
            customers: rows.filter((row) => row.isCustomer).length,
            unverified: rows.filter((row) => !row.emailVerified).length,
            suspended: rows.filter((row) => row.status.label === 'Suspended').length,
        };
    }

    get viewTabs() {
        return MEMBER_VIEWS.map((view) => ({ ...view, count: this.counts[view.id], isActive: view.id === this.view }));
    }

    get visibleRows() {
        const query = this.query.trim().toLowerCase();
        return this.rows.filter((row) => {
            if (this.view === 'staff' && row.isCustomer) return false;
            if (this.view === 'customers' && !row.isCustomer) return false;
            if (this.view === 'unverified' && row.emailVerified) return false;
            if (this.view === 'suspended' && row.status.label !== 'Suspended') return false;
            return !query || `${row.name} ${row.user.email ?? ''} ${row.user.phone ?? ''}`.toLowerCase().includes(query);
        });
    }

    get bulkNote() {
        return this.adminCapabilities.has('user_moderation') ? null : this.adminCapabilities.note('user_moderation');
    }

    @task *load() {
        try {
            const { users } = yield this.fetch.get(`companies/${this.args.organization.public_id}/users`, { limit: 500, paginate: 1 });
            this.users = users ?? [];
            this.failed = false;
        } catch {
            this.failed = true;
        }
    }

    @task({ restartable: true }) *search(event) {
        yield timeout(150);
        this.query = event.target.value;
    }

    @action setView(view) {
        this.view = view.id;
    }

    @action toggle(row, event) {
        event.stopPropagation();
        this.selected = row.isSelected ? this.selected.filter((id) => id !== row.id) : [...this.selected, row.id];
    }

    @action stop(event) {
        event.stopPropagation();
    }

    get selectedUsers() {
        return this.users.filter((user) => this.selected.includes(user.public_id ?? user.id));
    }

    /** Revoke sessions or suspend the selected members: one flow, one 2FA confirm. */
    @action bulk(id) {
        const users = this.selectedUsers;
        if (!users.length) return;
        this.flow = users.length === 1 ? { id, user: users[0], organization: this.args.organization } : { id, users, organization: this.args.organization };
    }

    @action closeFlow(result) {
        this.flow = null;
        if (result) {
            this.selected = [];
            this.load.perform();
        }
    }

    /** Sends an email verification code to each selected member who is not verified yet. */
    @task *sendVerification() {
        const users = this.selectedUsers.filter((user) => !user.email_verified_at && user.email);
        let sent = 0;
        for (const user of users) {
            try {
                yield this.fetch.post(`admin/users/${user.uuid ?? user.id}/verify`, { channel: 'email', mode: 'send' });
                sent += 1;
            } catch {
                // Counted below.
            }
        }
        const skipped = this.selected.length - users.length;
        this.notifications.info(`Verification sent to ${sent} of ${users.length}${skipped ? `; ${skipped} already verified or without email` : ''}.`);
    }
}
