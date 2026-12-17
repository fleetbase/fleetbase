import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import { format, isValid } from 'date-fns';
import organizationStatus from '../../../utils/admin/organization-status';
import { organizationActions } from '../../../utils/admin/organization-actions';

export const TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'members', label: 'Members' },
    { id: 'plan', label: 'Plan and limits' },
    { id: 'extensions', label: 'Extensions' },
    { id: 'activity', label: 'Activity and audit' },
    { id: 'settings', label: 'Settings' },
];

/**
 * OS1–OS6: an organization's sheet over the list. Opens on what a moderator
 * needs (anything pending, the figures, the owner and moderation), with the
 * members, plan and limits, extensions, activity and audit, and settings as
 * tabs. A member opens their user sheet on top (U1–U4).
 *
 * `@id` is the organization's public id; `@controller` holds `orgTab` and `member`.
 */
export default class AdminOrganizationsSheetComponent extends Component {
    @service fetch;
    @service('universe/menu-service') menuService;
    @service adminCapabilities;
    @service adminNavigation;
    @tracked organization = null;
    @tracked usage = null;
    @tracked failed = false;
    @tracked flow = null;

    constructor() {
        super(...arguments);
        this.load.perform();
    }

    get tab() {
        return this.args.controller?.orgTab ?? 'overview';
    }

    get tabs() {
        const registered = (this.menuService.getMenuItems('console:admin:organization:tabs') ?? [])
            .filter((tab) => tab?.slug && tab?.component)
            .map((tab) => ({ id: `ext:${tab.slug}`, label: tab.title, registered: tab }));
        return [...TABS, ...registered].map((tab) => ({
            ...tab,
            count: tab.id === 'members' ? (this.usage?.users_count ?? this.organization?.users_count) : undefined,
            isActive: tab.id === this.tab,
        }));
    }

    get currentRegisteredTab() {
        return this.tabs.find((tab) => tab.isActive && tab.registered)?.registered ?? null;
    }

    get status() {
        return organizationStatus(this.organization);
    }

    get moderationActions() {
        return organizationActions(this.status, this.adminCapabilities, { inSheet: true }).filter((item) => item.id !== 'impersonate');
    }

    get impersonateAction() {
        return organizationActions(this.status, this.adminCapabilities).find((item) => item.id === 'impersonate');
    }

    /** "company_drz8zsayan · created 4 Nov 2026 · US · UTC · USD" */
    get meta() {
        const organization = this.organization;
        if (!organization) return null;
        const created = organization.created_at instanceof Date && isValid(organization.created_at) ? `created ${format(organization.created_at, 'd MMM yyyy')}` : null;
        return [organization.public_id, created, organization.country, organization.timezone, organization.currency].filter(Boolean).join(' · ');
    }

    get context() {
        return { organization: this.organization, usage: this.usage, reload: () => this.load.perform() };
    }

    get memberId() {
        return this.args.controller?.member ?? null;
    }

    @task *load() {
        try {
            this.organization = yield this.fetch.get(`companies/find/${this.args.id}`, {}, { normalizeToEmberData: true, normalizeModelType: 'company' });
            this.failed = false;
            this.adminNavigation.setTrail(this.organization?.name);
        } catch {
            this.failed = true;
            return;
        }
        try {
            const { usage } = yield this.fetch.get(`companies/${this.organization.uuid}/usage`);
            this.usage = usage;
        } catch {
            this.usage = null;
        }
    }

    @action setTab(tab) {
        this.args.controller.orgTab = tab.id === 'overview' ? null : tab.id;
    }

    @action openMember(user) {
        this.args.controller.member = user?.public_id ?? user?.id ?? null;
    }

    @action closeMember() {
        this.args.controller.member = null;
    }

    @action run(item) {
        if (item.disabled) {
            return;
        }
        this.flow = { id: item.id, organization: this.organization, legacy: item.isLegacy };
    }

    @action closeFlow(result) {
        this.flow = null;
        if (result) {
            this.load.perform();
            this.args.onChanged?.();
        }
    }
}
