import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';
import { next } from '@ember/runloop';
import { task, timeout } from 'ember-concurrency';

/** The orders `admin/users` sorts by (core-api #359); the first is its default. */
export const USER_SORTS = [
    { id: '-created_at', label: 'Newest first' },
    { id: 'created_at', label: 'Oldest first' },
    { id: 'name', label: 'Name A–Z' },
    { id: '-last_login', label: 'Last signed in' },
];

/** Roles across the instance (`role` on a user, core-api): the admin's, an organization owner's, its members', drivers' and customers'. */
export const USER_ROLES = [
    { id: 'admin', label: 'System admin', short: 'Admin' },
    { id: 'owner', label: 'Owner', short: 'Owner' },
    { id: 'staff', label: 'Member', short: 'Member' },
    { id: 'driver', label: 'Driver', short: 'Driver' },
    { id: 'customer', label: 'Customer', short: 'Customer' },
];

export const TWO_FACTOR = [
    { id: null, label: 'Any' },
    { id: 'on', label: 'On' },
    { id: 'off', label: 'Off' },
];

/**
 * US1's Filter: narrows Users to one organization, a role and whether 2FA is on,
 * and orders the list. Changes apply at once; the button counts what differs from
 * the defaults. Role and 2FA show only when the server filters on them (`@extended`).
 *
 * @argument {Object|null} company `{ uuid, name }`
 * @argument {String|null} role one of `USER_ROLES`
 * @argument {String|null} twoFactor `on` or `off`
 * @argument {String} sort one of `USER_SORTS`
 * @argument {Boolean} extended the server filters on role and 2FA
 * @argument {Function} onChange called with `{ company, role, twoFactor, sort }`
 */
export default class AdminUsersFilterComponent extends Component {
    @service fetch;
    @tracked isOpen = false;
    @tracked candidates = [];
    @tracked searched = false;
    panelId = `${guidFor(this)}-filter`;
    sorts = USER_SORTS;
    roles = USER_ROLES;
    twoFactors = TWO_FACTOR;

    get sort() {
        return this.args.sort ?? USER_SORTS[0].id;
    }

    get count() {
        return [this.args.company, this.args.role, this.args.twoFactor, this.sort !== USER_SORTS[0].id].filter(Boolean).length;
    }

    /** What the filter holds now, to change one part of it. */
    get state() {
        return { company: this.args.company ?? null, role: this.args.role ?? null, twoFactor: this.args.twoFactor ?? null, sort: this.sort };
    }

    change(changes) {
        this.args.onChange?.({ ...this.state, ...changes });
    }

    @action toggle() {
        this.isOpen = !this.isOpen;
    }

    @action focusOut(event) {
        // The browser also sends focusout, mid-render, when a re-render removes the focused item (picking an
        // organization swaps the list for the chosen one). Focus has not left the filter then, and closing during that
        // render would update a value it already read. So decide once the render is done: an item that is gone was
        // removed, not left.
        const { target, currentTarget, relatedTarget } = event;
        next(() => {
            if (this.isOpen && target.isConnected && !currentTarget.contains(relatedTarget)) {
                this.isOpen = false;
            }
        });
    }

    @action keydown(event) {
        if (event.key === 'Escape' && this.isOpen) {
            event.stopPropagation();
            this.isOpen = false;
        }
    }

    @task({ restartable: true }) *searchOrganizations(event) {
        const query = event.target.value.trim();
        yield timeout(250);
        if (query.length < 2) {
            this.candidates = [];
            this.searched = false;
            return;
        }
        try {
            const { organizations } = yield this.fetch.get('admin/organizations', { query, limit: 6 });
            this.candidates = organizations ?? [];
        } catch {
            this.candidates = [];
        }
        this.searched = true;
    }

    @action setCompany(organization) {
        this.candidates = [];
        this.searched = false;
        this.change({ company: organization ? { uuid: organization.uuid, name: organization.name } : null });
    }

    /** A role chip: choosing the chosen one clears it. */
    @action setRole(role) {
        this.change({ role: this.args.role === role.id ? null : role.id });
    }

    @action setTwoFactor(option) {
        this.change({ twoFactor: option.id });
    }

    @action setSort(sort) {
        this.change({ sort: sort.id });
    }

    @action clear() {
        this.candidates = [];
        this.searched = false;
        this.args.onChange?.({ company: null, role: null, twoFactor: null, sort: USER_SORTS[0].id });
    }
}
