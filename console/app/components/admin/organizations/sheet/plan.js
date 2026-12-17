import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';

/** Limits known before the limit registry (core-api #359): usage from the org's figures, the instance default. */
const KNOWN_LIMITS = [
    { key: 'users', title: 'Users', usageKey: 'users_count' },
    { key: 'drivers', title: 'Drivers', usageKey: 'drivers_count' },
    { key: 'api_requests_per_minute', title: 'API requests per minute' },
    { key: 'sms_per_day', title: 'SMS per day (SMS Guard)' },
];

const SOURCES = { default: 'Default', override: 'Override', plan: 'Plan' };

/**
 * OS3: what the organization may use — its plan, and each limit with its usage
 * and where it comes from. Edits go through the plan-and-limits flow (FO3).
 */
export default class AdminOrganizationsSheetPlanComponent extends Component {
    @service fetch;
    @service adminCapabilities;
    @tracked limits = null;

    constructor() {
        super(...arguments);
        if (this.adminCapabilities.has('org_limits')) {
            this.load.perform();
        }
    }

    get rows() {
        if (this.limits) {
            return this.limits.map((limit) => ({
                ...limit,
                used: limit.usage ?? limit.used ?? '—',
                limit: limit.limit ?? limit.default ?? 'No limit',
                source: SOURCES[limit.source] ?? limit.source ?? '—',
                isOverride: limit.source === 'override',
            }));
        }
        const usage = this.args.usage ?? {};
        return KNOWN_LIMITS.map((limit) => ({ ...limit, used: limit.usageKey ? (usage[limit.usageKey] ?? '—') : '—', limit: '—', source: '—' }));
    }

    get canEdit() {
        return this.adminCapabilities.has('org_limits');
    }

    @task *load() {
        try {
            const { limits } = yield this.fetch.get(`admin/organizations/${this.args.organization.uuid}/limits`);
            this.limits = limits ?? null;
        } catch {
            this.limits = null;
        }
    }
}
