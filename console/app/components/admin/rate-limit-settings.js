import AdminRateLimitsComponent from './rate-limits';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';

/**
 * Security › Traffic and abuse › Rate limits (TA1): the default limit and the
 * organization overrides as rows. An override whose organization no longer
 * exists shows as orphaned, with Remove. Edits wait in a save bar.
 *
 * Keeps `Admin::RateLimits`' endpoints and payload (this extends it).
 */
export default class AdminRateLimitSettingsComponent extends AdminRateLimitsComponent {
    @tracked saved = null;
    @tracked editing = null;
    @tracked adding = false;
    lastResponse = null;

    apply(response = {}) {
        super.apply(response);
        this.lastResponse = response;
        this.saved = JSON.stringify(this.payload());
        this.editing = null;
        this.adding = false;
    }

    get rows() {
        // Read the tracked fields so a row's line follows its edits.
        return this.overrides.map((override) => {
            const orphaned = !override.company_name && !override.company_id;
            const limit = override.unlimited ? 'Unlimited' : `${override.max_attempts ?? '—'} / ${this.windowLabel}`;
            return {
                override,
                orphaned,
                name: orphaned ? 'Unknown organization' : (override.company_name ?? override.company_id),
                sub: orphaned ? `${String(override.company_uuid).slice(0, 8)}… · organization no longer exists` : [limit, override.note].filter(Boolean).join(' · '),
                isEditing: this.editing === override,
            };
        });
    }

    get windowLabel() {
        return Number(this.decayMinutes) === 1 ? 'min' : `${this.decayMinutes} min`;
    }

    get changes() {
        if (!this.saved) {
            return [];
        }
        const saved = JSON.parse(this.saved);
        const current = this.payload();
        const changes = [];
        if (current.enabled !== saved.enabled) changes.push('Rate limiting');
        if (current.max_attempts !== saved.max_attempts) changes.push('Requests per minute');
        if (current.decay_minutes !== saved.decay_minutes) changes.push('Window');
        if (current.track_consumers !== saved.track_consumers) changes.push('Track consumers');
        if (JSON.stringify(current.overrides) !== JSON.stringify(saved.overrides)) changes.push('Organization overrides');
        return changes;
    }

    get summary() {
        return `${this.changes.length} unsaved · ${this.changes.join(', ')}`;
    }

    @action edit(override) {
        this.editing = this.editing === override ? null : override;
    }

    @action toggleAdding() {
        this.adding = !this.adding;
    }

    @action pick(company) {
        this.addOverride(company);
        this.adding = false;
        this.editing = this.overrides[this.overrides.length - 1] ?? null;
    }

    @action setNumber(key, event) {
        this[key] = event.target.value;
    }

    @action setOverride(override, key, event) {
        this.updateOverride(override, key, event?.target ? event.target.value : event);
        // Overrides are edited in place; nudge the list so the save bar sees it.
        this.overrides = [...this.overrides];
    }

    @action remove(override) {
        this.removeOverride(override);
        if (this.editing === override) {
            this.editing = null;
        }
    }

    @action discard() {
        this.apply(this.lastResponse ?? {});
    }
}
