import AdminSmsGuardComponent, { toList, toLimit } from './sms-guard';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';

const MODES = [
    { label: 'Off', value: 'off' },
    { label: 'Monitor', value: 'monitor' },
    { label: 'Enforce', value: 'enforce' },
];

/** The save bar's names for each part of the payload. */
const PARTS = [
    ['Mode', (payload) => [payload.enabled, payload.mode]],
    ['Per destination', (payload) => payload.limits.destination],
    ['Per IP address', (payload) => payload.limits.ip],
    ['Per organization', (payload) => payload.limits.company],
    ['New organizations', (payload) => payload.limits.probation],
    ['Whole platform', (payload) => payload.limits.platform],
    ['Circuit breaker', (payload) => payload.breaker],
    ['Blocked destinations', (payload) => payload.validation],
    ['Alert emails', (payload) => payload.alert_emails],
    ['Organization exceptions', (payload) => payload.overrides],
];

/**
 * Security › Traffic and abuse › SMS Guard: the mode as one choice, budgets per
 * destination, IP address, organization and the platform as rows of unit
 * inputs, the breaker's thresholds as rows, and the blocked destinations,
 * organization exceptions, pauses and usage as single-line tables. Edits wait
 * in a save bar (⌘S saves); pausing and lifting a pause apply at once, as they
 * always did.
 *
 * Keeps `Admin::SmsGuard`'s endpoints and payload (this extends it), and adds
 * the per-IP budget the server already enforces (`limits.ip`) to the payload.
 */
export default class AdminSmsGuardSettingsComponent extends AdminSmsGuardComponent {
    @tracked ipPer15Minutes = 5;
    @tracked ipPerDay = 20;
    @tracked saved = null;
    @tracked adding = false;
    @tracked editing = null;
    @tracked pausing = false;
    @tracked blockKind = 'country';
    @tracked blockValue = '';
    lastResponse = null;

    modes = MODES;

    constructor() {
        super(...arguments);
        document.addEventListener('keydown', this.saveShortcut);
    }

    willDestroy() {
        super.willDestroy(...arguments);
        document.removeEventListener('keydown', this.saveShortcut);
    }

    /** ⌘S / Ctrl+S saves what the bar lists. */
    saveShortcut = (event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === 's' && this.changes.length && !this.save.isRunning) {
            event.preventDefault();
            this.save.perform();
        }
    };

    apply(response = {}) {
        super.apply(response);
        const ip = response.settings?.limits?.ip ?? {};
        this.ipPer15Minutes = ip.per_15_minutes ?? null;
        this.ipPerDay = ip.per_day ?? null;
        this.lastResponse = response;
        this.saved = JSON.stringify(this.payload());
        this.editing = null;
        this.adding = false;
    }

    payload() {
        const payload = super.payload();
        payload.limits.ip = { per_15_minutes: toLimit(this.ipPer15Minutes), per_day: toLimit(this.ipPerDay) };
        return payload;
    }

    get modeValue() {
        return this.enabled ? this.mode : 'off';
    }

    get modeSub() {
        if (!this.enabled) return 'Nothing is refused or counted';
        return this.isMonitoring ? 'Every message goes through; what would be refused is logged' : 'Refuses over-budget messages and pauses abusers';
    }

    get changes() {
        if (!this.saved) {
            return [];
        }
        const saved = JSON.parse(this.saved);
        const current = this.payload();
        return PARTS.filter(([, part]) => JSON.stringify(part(current)) !== JSON.stringify(part(saved))).map(([label]) => label);
    }

    get summary() {
        return `${this.changes.length} unsaved · ${this.changes.join(', ')}`;
    }

    get blocked() {
        return [
            ...toList(this.blockedCountries).map((value) => ({ kind: 'country', kindLabel: 'Country', value: value.toUpperCase() })),
            ...toList(this.blockedPrefixes).map((value) => ({ kind: 'prefix', kindLabel: 'Number prefix', value })),
        ];
    }

    get exceptionRows() {
        return this.overrides.map((override) => ({
            override,
            name: override.company_name ?? override.company_id ?? override.company_uuid,
            budget: override.unlimited ? 'Unlimited' : override.per_day === null || override.per_day === '' ? 'No daily limit' : `${override.per_day} / day`,
            countries: toList(override.allowed_countries).join(', ') || 'Any',
            isEditing: this.editing === override,
        }));
    }

    get pauseRowsShown() {
        return this.pauses.map((pause) => ({ ...pause, setBy: pause.auto ? 'Breaker' : 'Administrator' }));
    }

    @action setMode(value) {
        if (value === 'off') {
            this.enabled = false;
            return;
        }
        this.enabled = true;
        this.mode = value;
    }

    @action set(key, event) {
        this[key] = event?.target ? event.target.value : event;
    }

    @action setBlockKind(event) {
        this.blockKind = event.target.value;
    }

    @action addBlocked(event) {
        event?.preventDefault?.();
        const value = this.blockValue.trim();
        if (!value) {
            return;
        }
        if (this.blockKind === 'country') {
            this.blockedCountries = [...new Set([...toList(this.blockedCountries), value.toUpperCase()])].join(', ');
        } else {
            this.blockedPrefixes = [...new Set([...toList(this.blockedPrefixes), value.startsWith('+') ? value : `+${value}`])].join(', ');
        }
        this.blockValue = '';
    }

    @action removeBlocked(entry) {
        if (entry.kind === 'country') {
            this.blockedCountries = toList(this.blockedCountries)
                .filter((value) => value.toUpperCase() !== entry.value)
                .join(', ');
        } else {
            this.blockedPrefixes = toList(this.blockedPrefixes)
                .filter((value) => value !== entry.value)
                .join(', ');
        }
    }

    @action toggleAdding() {
        this.adding = !this.adding;
    }

    @action pick(company) {
        this.addOverride(company);
        this.adding = false;
        this.editing = this.overrides[this.overrides.length - 1] ?? null;
    }

    @action edit(override) {
        this.editing = this.editing === override ? null : override;
    }

    @action setOverride(override, key, event) {
        this.updateOverride(override, key, event?.target ? event.target.value : event);
    }

    @action remove(override) {
        this.removeOverride(override);
        if (this.editing === override) {
            this.editing = null;
        }
    }

    @action togglePausing() {
        this.pausing = !this.pausing;
    }

    @action discard() {
        this.apply(this.lastResponse ?? {});
    }
}
