import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task, timeout } from 'ember-concurrency';
import { format, isToday, isValid, parseISO } from 'date-fns';
import { userStatus, userActions, isAdminUser, hasTwoFa } from '../../../utils/admin/user-actions';
import { mask } from './sheet';
import { USER_ROLES, USER_SORTS } from './filter';

export const USER_VIEWS = [
    { id: 'all', label: 'All' },
    { id: 'admins', label: 'System admins' },
    { id: 'unverified', label: 'Unverified' },
    { id: 'not_activated', label: 'Not activated' },
    { id: 'suspended', label: 'Suspended' },
    { id: 'customers', label: 'Customers' },
];

/** The Role column: the server's `role` (core-api), else what the user's type says. */
export function roleLabel(user) {
    const role = USER_ROLES.find((entry) => entry.id === user?.role);
    if (role) return role.short;
    if (user?.role === 'contact') return 'Contact';
    if (isAdminUser(user)) return 'Admin';
    return { customer: 'Customer', driver: 'Driver', contact: 'Contact' }[user?.type] ?? user?.role_name ?? 'Member';
}

/**
 * US1 and US2: everyone on the instance (`admin/users`, core-api #359), with a
 * System admins view. A row opens the same user sheet as an organization's
 * Members tab; Grant admin… asks for the person first.
 */
export default class AdminUsersListComponent extends Component {
    @service fetch;
    @service adminCapabilities;
    @tracked users = [];
    @tracked counts = {};
    @tracked meta = {};
    @tracked view = 'all';
    @tracked query = '';
    @tracked page = 1;
    /** The Filter's organization (`{ uuid, name }`) and order. */
    @tracked company = null;
    @tracked role = null;
    @tracked twoFactor = null;
    @tracked sort = USER_SORTS[0].id;
    @tracked open = null;
    @tracked flow = null;
    /** Picking the person to make a system admin: started by "Grant admin…" in the page header. */
    get picking() {
        return this.args.picking === true;
    }

    constructor() {
        super(...arguments);
        this.load.perform();
    }

    get viewTabs() {
        return USER_VIEWS.map((view) => ({ ...view, count: this.counts[view.id], isActive: view.id === this.view }));
    }

    get isAdmins() {
        return this.view === 'admins';
    }

    get rows() {
        return this.users.map((user) => ({
            user,
            id: user.public_id ?? user.uuid,
            name: user.name,
            email: mask(user.email) ?? '—',
            organization: user.primary_organization?.name ?? '—',
            more: Math.max(0, (user.organizations_count ?? 0) - 1),
            role: roleLabel(user),
            status: userStatus(user),
            twoFa: hasTwoFa(user),
            lastLogin: this.lastLogin(user.last_login),
            actions: userActions(user, this.adminCapabilities),
        }));
    }

    get adminsWithoutTwoFa() {
        return this.rows.filter((row) => !row.twoFa).map((row) => row.name);
    }

    get summary() {
        const total = this.meta?.total ?? this.rows.length;
        return `${total} ${total === 1 ? 'person' : 'people'} · open a row for the user sheet`;
    }

    get hasPrevious() {
        return this.page > 1;
    }

    get hasNext() {
        return this.page < (this.meta?.last_page ?? 1);
    }

    lastLogin(value) {
        if (!value) return '—';
        const date = parseISO(String(value));
        if (!isValid(date)) return '—';
        return isToday(date) ? 'Today' : format(date, 'd MMM');
    }

    @task({ restartable: true }) *load() {
        try {
            // The fetch service serializes an undefined value as "undefined": send each filter only when there is one.
            const params = {
                view: this.view,
                page: this.page,
                limit: 25,
                ...(this.query ? { query: this.query } : {}),
                ...(this.company ? { company: this.company.uuid } : {}),
                ...(this.role ? { role: this.role } : {}),
                ...(this.twoFactor ? { two_factor: this.twoFactor } : {}),
                ...(this.sort !== USER_SORTS[0].id ? { sort: this.sort } : {}),
            };
            const response = yield this.fetch.get('admin/users', params);
            this.users = response?.users ?? [];
            this.counts = response?.counts ?? {};
            this.meta = response?.meta ?? {};
        } catch {
            this.users = [];
        }
    }

    @task({ restartable: true }) *search(event) {
        const value = event.target.value;
        yield timeout(300);
        this.query = value;
        this.page = 1;
        yield this.load.perform();
    }

    @action setView(view) {
        this.view = view.id;
        this.page = 1;
        this.load.perform();
    }

    /** The server filters on role and 2FA once its users carry `role` (core-api); until then the Filter hides them. */
    get filtersExtended() {
        return this.users.some((user) => user.role !== undefined) || Boolean(this.role || this.twoFactor);
    }

    @action setFilter({ company, role = null, twoFactor = null, sort }) {
        this.company = company;
        this.role = role;
        this.twoFactor = twoFactor;
        this.sort = sort;
        this.page = 1;
        this.load.perform();
    }

    @action previousPage() {
        this.page -= 1;
        this.load.perform();
    }

    @action nextPage() {
        this.page += 1;
        this.load.perform();
    }

    @action select(row) {
        if (this.picking) {
            this.args.onStopPicking?.();
            this.flow = { id: 'grant-admin', user: row.user };
            return;
        }
        this.open = row.id;
    }

    @action close() {
        this.open = null;
    }

    @action run(row, item) {
        if (item.disabled) return;
        this.flow = { id: item.id, user: row.user, isLegacy: item.isLegacy };
    }

    @action closeFlow(result) {
        this.flow = null;
        if (result) this.load.perform();
    }

    /** Admins are already admins: picking starts from everyone. */
    @action pickingChanged() {
        if (this.picking && this.view === 'admins') {
            this.setView({ id: 'all' });
        }
    }

    @action stop(event) {
        event.stopPropagation();
    }
}
