import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';
import { task, timeout } from 'ember-concurrency';

/** The orders `admin/users` sorts by (core-api #359); the first is its default. */
export const USER_SORTS = [
    { id: '-created_at', label: 'Newest first' },
    { id: 'created_at', label: 'Oldest first' },
    { id: 'name', label: 'Name A–Z' },
    { id: '-last_login', label: 'Last signed in' },
];

/**
 * US1's Filter: narrows Users to one organization and orders the list. Changes
 * apply at once; the button counts what differs from the defaults.
 *
 * @argument {Object|null} company `{ uuid, name }`
 * @argument {String} sort one of `USER_SORTS`
 * @argument {Function} onChange called with `{ company, sort }`
 */
export default class AdminUsersFilterComponent extends Component {
    @service fetch;
    @tracked isOpen = false;
    @tracked candidates = [];
    @tracked searched = false;
    panelId = `${guidFor(this)}-filter`;
    sorts = USER_SORTS;

    get sort() {
        return this.args.sort ?? USER_SORTS[0].id;
    }

    get count() {
        return (this.args.company ? 1 : 0) + (this.sort !== USER_SORTS[0].id ? 1 : 0);
    }

    @action toggle() {
        this.isOpen = !this.isOpen;
    }

    @action focusOut(event) {
        if (!event.currentTarget.contains(event.relatedTarget)) {
            this.isOpen = false;
        }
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
        this.args.onChange?.({ company: organization ? { uuid: organization.uuid, name: organization.name } : null, sort: this.sort });
    }

    @action setSort(sort) {
        this.args.onChange?.({ company: this.args.company ?? null, sort: sort.id });
    }

    @action clear() {
        this.candidates = [];
        this.searched = false;
        this.args.onChange?.({ company: null, sort: USER_SORTS[0].id });
    }
}
