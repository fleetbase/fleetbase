import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task, timeout } from 'ember-concurrency';
import organizationStatus, { read } from '../../../utils/admin/organization-status';
import { organizationActions } from '../../../utils/admin/organization-actions';

/** OR1 views: what needs a moderator. Each sets the list's existing filters. */
export const VIEWS = [
    { id: 'all', label: 'All', params: {} },
    { id: 'attention', label: 'Needs attention', params: { needs_attention: 1 } },
    { id: 'onboarding', label: 'Onboarding open', params: { onboarding_completed: false } },
    { id: 'suspended', label: 'Suspended', params: { status: 'suspended' } },
    { id: 'archived', label: 'Archived', params: { status: 'archived' } },
];

const VIEW_KEYS = ['needs_attention', 'onboarding_completed', 'status'];

/**
 * OR1: every organization, views for what needs a moderator, and a row menu
 * with the same actions as the sheet (OS1). A row opens the sheet over the list.
 * `@controller` is the organizations index controller (its query params hold
 * the view, search, page and the open sheet), `@organizations` the page of rows.
 */
export default class AdminOrganizationsListComponent extends Component {
    @service store;
    @service adminCapabilities;
    @service adminNavigation;
    @tracked counts = {};
    @tracked flow = null;

    views = VIEWS;

    constructor() {
        super(...arguments);
        this.loadCounts.perform();
    }

    get view() {
        const controller = this.args.controller;
        return VIEWS.find((view) => view.id !== 'all' && Object.entries(view.params).every(([key, value]) => String(controller?.[key]) === String(value)))?.id ?? 'all';
    }

    get viewTabs() {
        return VIEWS.map((view) => ({ ...view, count: this.counts[view.id], isActive: view.id === this.view }));
    }

    get rows() {
        return (this.args.organizations ?? []).map((organization) => {
            const status = organizationStatus(organization);
            return {
                organization,
                id: read(organization, 'public_id'),
                name: read(organization, 'name'),
                status,
                plan: read(organization, 'plan') ?? null,
                owner: read(organization, 'owner')?.get?.('name') ?? read(organization, 'owner_name') ?? null,
                users: read(organization, 'users_count') ?? 0,
                country: read(organization, 'country'),
                actions: organizationActions(status, this.adminCapabilities),
            };
        });
    }

    get total() {
        return this.args.organizations?.meta?.total ?? this.rows.length;
    }

    get summary() {
        const users = this.rows.reduce((sum, row) => sum + (Number(row.users) || 0), 0);
        return `${this.total} organization${this.total === 1 ? '' : 's'} · ${users} users on this page · row menu, or open the sheet for every action`;
    }

    get selected() {
        return this.args.controller?.org ?? null;
    }

    @task *loadCounts() {
        const counts = {};
        yield Promise.all(
            VIEWS.map(async (view) => {
                try {
                    const result = await this.store.query('company', { view: 'admin', limit: 1, ...view.params });
                    counts[view.id] = result?.meta?.total ?? result?.length ?? 0;
                } catch {
                    counts[view.id] = null;
                }
            })
        );
        this.counts = counts;
    }

    @task({ restartable: true }) *search(event) {
        const value = event.target.value;
        yield timeout(300);
        this.args.controller.query = value || null;
        this.args.controller.page = 1;
    }

    @action setView(view) {
        const controller = this.args.controller;
        for (const key of VIEW_KEYS) {
            controller[key] = null;
        }
        controller.missing_owner = null;
        controller.inactive_status = null;
        for (const [key, value] of Object.entries(view.params)) {
            controller[key] = value;
        }
        controller.page = 1;
    }

    @action open(row, tab = null) {
        this.args.controller.org = row.id;
        this.args.controller.orgTab = tab;
        this.args.controller.member = null;
    }

    @action close() {
        this.args.controller.org = null;
        this.args.controller.orgTab = null;
        this.args.controller.member = null;
        this.adminNavigation.setTrail(null);
    }

    @action run(row, item) {
        if (item.disabled) {
            return;
        }
        if (item.id === 'open') {
            return this.open(row);
        }
        this.flow = { id: item.id, organization: row.organization, legacy: item.isLegacy };
    }

    @action closeFlow(result) {
        this.flow = null;
        if (result) {
            this.loadCounts.perform();
            this.args.onChanged?.();
        }
    }

    /** The row menu's cell keeps its clicks from opening the row. */
    @action stop(event) {
        event.stopPropagation();
    }

    @action previousPage() {
        this.args.controller.page = Math.max(1, (this.args.controller.page ?? 1) - 1);
    }

    @action nextPage() {
        this.args.controller.page = (this.args.controller.page ?? 1) + 1;
    }

    get hasPrevious() {
        return (this.args.controller?.page ?? 1) > 1;
    }

    get hasNext() {
        const meta = this.args.organizations?.meta;
        return meta ? (meta.current_page ?? 1) < (meta.last_page ?? 1) : false;
    }
}
