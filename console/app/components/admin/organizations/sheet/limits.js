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

const SOURCES = { default: 'Default', override: 'Override' };

/** A source an extension adds (`plan` from Billing, say) reads as its name. */
const sourceLabel = (source) => SOURCES[source] ?? (typeof source === 'string' && source ? source.charAt(0).toUpperCase() + source.slice(1) : '—');

/**
 * OS3: what the organization may use — each limit with its usage and where it
 * comes from. Edits go through the limits flow (FO3); extensions add panels
 * under it (`console:admin:organization:limits-panels`).
 */
export default class AdminOrganizationsSheetLimitsComponent extends Component {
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
                source: sourceLabel(limit.source),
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
