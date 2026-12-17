import ConfigureSocketComponent, { MODES } from '../configure/socket';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';

/** The modes as the row's select offers them; the row's sub says what the chosen one does. */
const MODE_LABELS = { off: 'Off', log: 'Log only', enforce: 'Enforce' };

function capitalize(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
}

const MODE_DESCRIPTIONS = Object.fromEntries(MODES.map(({ value, label }) => [value, capitalize(label.replace(/^[^:]+:\s*/, ''))]));

const FIELD_LABELS = {
    enabled: 'Socket authentication',
    mode: 'Mode',
    token_ttl: 'Token lifetime',
    origins: 'Allowed origins',
    publisher_origin: 'Publisher origin',
};

const EVENT_TONES = { green: 'ok', red: 'crit', blue: 'info' };

/**
 * Platform › Infrastructure › Realtime: the socket server's status as a row with
 * Refresh, what it runs and its connections as rows, recent denials as a compact
 * table, the overridable settings as rows (each on the environment until
 * overridden), and the test console. Edits wait in a save bar.
 *
 * Keeps `Configure::Socket`'s endpoints and payload (this extends it): saving
 * goes through its save(), which asks before it starts enforcing.
 */
export default class AdminRealtimeSettingsComponent extends ConfigureSocketComponent {
    @tracked saved = null;
    lastResponse = null;

    modeOptions = MODES.map(({ value }) => ({ value, label: MODE_LABELS[value] ?? value }));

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
        if ((event.metaKey || event.ctrlKey) && event.key === 's' && this.changes.length && !this.saveSettings.isRunning) {
            event.preventDefault();
            this.save();
        }
    };

    apply(response) {
        super.apply(response);
        this.lastResponse = response;
        this.saved = JSON.stringify(this.payload());
    }

    get isFirstLoad() {
        return !this.settings;
    }

    get changes() {
        if (!this.saved) {
            return [];
        }
        const saved = JSON.parse(this.saved);
        const current = this.payload();
        return Object.keys(FIELD_LABELS)
            .filter((field) => JSON.stringify(current[field]) !== JSON.stringify(saved[field]))
            .map((field) => FIELD_LABELS[field]);
    }

    get summary() {
        return `${this.changes.length} unsaved · ${this.changes.join(', ')}`;
    }

    get reachable() {
        return Boolean(this.status);
    }

    get statusSub() {
        if (this.status) {
            return 'Reachable from the API';
        }
        return this.statusError ?? 'No status was returned';
    }

    get connectionsLabel() {
        if (!this.status) {
            return '—';
        }
        const clients = this.status.clients ?? 0;
        const pending = this.status.pending_clients;
        return pending ? `${clients} (+${pending} connecting)` : String(clients);
    }

    get runningLabel() {
        const server = this.serverConfig;
        if (!server) {
            return '—';
        }
        return `${server.enabled ? 'On' : 'Off'}, ${MODE_LABELS[server.mode] ?? server.mode ?? 'default'}`;
    }

    get runningSub() {
        const server = this.serverConfig;
        if (!server) {
            return this.status ? 'Not reported by this socket server version' : 'What the socket server runs';
        }
        return `From ${server.source === 'api' ? 'the API' : 'its environment'}`;
    }

    get lastSyncValue() {
        if (this.serverConfig) {
            return this.lastSyncLabel || 'Never';
        }
        return '—';
    }

    get modeSub() {
        return MODE_DESCRIPTIONS[this.inherits?.mode ? this.settings?.mode : this.mode] ?? 'What happens to subscriptions the API does not authorize';
    }

    /** The effective value of each field, for a row that uses the environment. */
    get effective() {
        const settings = this.settings ?? {};
        return {
            enabled: settings.enabled ? 'On' : 'Off',
            mode: settings.mode ? (MODE_LABELS[settings.mode] ?? settings.mode) : 'Server default',
            token_ttl: settings.token_ttl ? `${settings.token_ttl} s` : 'Server default',
            origins: settings.origins || 'Server default',
            publisher_origin: settings.publisher_origin || 'Server default',
        };
    }

    /** The test console's events, one line each: JSON payloads are folded onto one line. */
    get eventRows() {
        return this.events.map((event) => ({
            time: event.time,
            tone: EVENT_TONES[event.color] ?? 'info',
            line: String(event.content ?? '').replace(/\s*\n\s*/g, ' '),
            full: event.content,
        }));
    }

    get testResult() {
        if (!this.testResponse) {
            return null;
        }
        const passed = this.testResponse.status !== 'error';
        return { passed, label: passed ? 'Sent' : 'Failed', tone: passed ? 'ok' : 'crit', message: this.testResponse.message };
    }

    @action override(field) {
        this.toggleInherit(field, false);
    }

    @action useEnvironment(field) {
        this.toggleInherit(field, true);
    }

    @action selectMode(event) {
        this.setMode(event.target.value);
    }

    @action set(key, event) {
        this[key] = event.target.value;
    }

    @action discard() {
        super.apply(this.lastResponse ?? {});
    }
}
