import ConfigureNotificationChannelsComponent from '../configure/notification-channels';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';

const PROVIDERS = {
    apn: { name: 'Apple (APNs)', icon: 'apple', prefix: 'fab', tokenKey: 'apnToken', tokenLabel: 'APNs device token' },
    firebase: { name: 'Firebase (FCM)', icon: 'fire', prefix: 'fas', tokenKey: 'fcmToken', tokenLabel: 'FCM registration token' },
};

/** What the save bar compares; the uploaded file objects are display only. */
const APN_KEYS = ['key_id', 'team_id', 'app_bundle_id', 'private_key_file_id', 'private_key_path', 'production'];
const FIREBASE_KEYS = ['credentials', 'credentials_file_id', 'credentials_file_path'];

/** The config as the server takes it: without the file objects shown in the sheet. */
function withoutFile(config = {}, fileKey) {
    // eslint-disable-next-line no-unused-vars
    const { [fileKey]: file, ...rest } = config ?? {};
    return rest;
}

function pick(config = {}, keys) {
    return Object.fromEntries(keys.map((key) => [key, config?.[key] ?? null]));
}

/**
 * Platform › Messaging › Push: Apple and Firebase as provider rows (like PS3's
 * SMS providers), Edit opens a sheet with the provider's fields and key file,
 * Test sends a push to one device through that provider from a popover. Edits
 * wait in a save bar (⌘S saves).
 *
 * Keeps `Configure::NotificationChannels`' state, endpoints and payloads (this
 * extends it): `settings/notification-channels-config` to load and save,
 * `settings/test-notification-channels-config` to test. A test carries only the
 * tested provider's device token, so it reaches that provider alone.
 */
export default class AdminPushSettingsComponent extends ConfigureNotificationChannelsComponent {
    @tracked saved = null;
    @tracked editing = null;
    @tracked testingProvider = null;
    @tracked testTook = null;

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
        if ((event.metaKey || event.ctrlKey) && event.key === 's' && this.changes.length && !this.saveAll.isRunning) {
            event.preventDefault();
            this.saveAll.perform();
        }
    };

    /** `Configure::NotificationChannels`' load, then the save bar's baseline. */
    @action loadConfigValues() {
        this.isLoading = true;

        return this.fetch
            .get('settings/notification-channels-config')
            .then((response) => {
                this.setConfigValues(response ?? {});
                this.snapshot();
            })
            .catch((error) => {
                this.notifications.serverError(error);
            })
            .finally(() => {
                this.isLoading = false;
            });
    }

    /** The server may send null for a provider that was never set up. */
    @action setConfigValues(config) {
        if (config.apn) this.apn = { ...this.apn, ...config.apn };
        if (config.firebase) this.firebase = { ...this.firebase, ...config.firebase };
    }

    get apnState() {
        const apn = this.apn ?? {};
        const hasKey = Boolean(apn.private_key_file_id || apn.private_key_path || apn.private_key_content);
        const filled = [apn.key_id, apn.team_id, apn.app_bundle_id, hasKey].filter(Boolean).length;
        if (filled === 4) return 'ready';
        return filled === 0 ? 'off' : 'incomplete';
    }

    get firebaseState() {
        const firebase = this.firebase ?? {};
        const credentials = firebase.credentials;
        const hasCredentials = Boolean(firebase.credentials_file_id || (credentials && (typeof credentials === 'object' ? Object.keys(credentials).length : String(credentials).trim())));
        return hasCredentials ? 'ready' : 'off';
    }

    get firebaseProject() {
        const credentials = this.firebase?.credentials;
        if (credentials && typeof credentials === 'object') {
            return credentials.project_id ?? null;
        }
        try {
            return credentials ? (JSON.parse(credentials)?.project_id ?? null) : null;
        } catch {
            return null;
        }
    }

    get rows() {
        const apn = this.apn ?? {};
        const firebase = this.firebase ?? {};
        return [
            {
                key: 'apn',
                ...PROVIDERS.apn,
                state: this.apnState,
                sub:
                    this.apnState === 'off'
                        ? 'iOS apps · not set up'
                        : [apn.app_bundle_id, apn.team_id && `Team ${apn.team_id}`, apn.production ? 'Production' : 'Sandbox', this.apnState === 'incomplete' && 'missing fields']
                              .filter(Boolean)
                              .join(' · '),
            },
            {
                key: 'firebase',
                ...PROVIDERS.firebase,
                state: this.firebaseState,
                sub:
                    this.firebaseState === 'off'
                        ? 'Android and web · not set up'
                        : this.firebaseProject
                          ? `Project ${this.firebaseProject} · Service account key`
                          : (firebase.credentials_file?.original_filename ?? 'Service account key'),
            },
        ].map((row) => ({
            ...row,
            pill: { ready: { tone: 'ok', label: 'Configured' }, incomplete: { tone: 'warn', label: 'Incomplete' }, off: { tone: null, label: 'Off' } }[row.state],
        }));
    }

    get editingRow() {
        return this.rows.find((row) => row.key === this.editing) ?? null;
    }

    get testingRow() {
        return this.rows.find((row) => row.key === this.testingProvider) ?? null;
    }

    get testToken() {
        const tokenKey = this.testingRow?.tokenKey;
        return tokenKey ? this[tokenKey] : null;
    }

    get testSucceeded() {
        return this.testResponse && this.testResponse.status !== 'error';
    }

    get current() {
        return { apn: pick(this.apn, APN_KEYS), firebase: pick(this.firebase, FIREBASE_KEYS) };
    }

    get changes() {
        if (!this.saved) {
            return [];
        }
        const current = this.current;
        const changes = [];
        if (JSON.stringify(current.apn) !== JSON.stringify(this.saved.current.apn)) changes.push(PROVIDERS.apn.name);
        if (JSON.stringify(current.firebase) !== JSON.stringify(this.saved.current.firebase)) changes.push(PROVIDERS.firebase.name);
        return changes;
    }

    get summary() {
        return `${this.changes.length} unsaved · ${this.changes.join(', ')}`;
    }

    snapshot() {
        this.saved = { current: this.current, apn: { ...this.apn }, firebase: { ...this.firebase } };
    }

    @action edit(key) {
        this.editing = key;
        this.testingProvider = null;
    }

    @action closeEditor() {
        this.editing = null;
    }

    @action setApnField(key, event) {
        this.apn = { ...this.apn, [key]: event.target.value };
    }

    @action toggleTest(key) {
        this.testingProvider = this.testingProvider === key ? null : key;
        this.testResponse = null;
        this.testTook = null;
    }

    @action setTestValue(key, event) {
        this[key] = event.target.value;
    }

    @action discard() {
        this.apn = { ...this.saved.apn };
        this.firebase = { ...this.saved.firebase };
        this.editing = null;
    }

    /** `Configure::NotificationChannels`' test, with only the tested provider's token. */
    @task *sendTest() {
        const row = this.testingRow;
        if (!row) {
            return;
        }
        const started = performance.now();
        this.testResponse = null;
        try {
            this.testResponse = yield this.fetch.post('settings/test-notification-channels-config', {
                apn: withoutFile(this.apn, 'private_key_file'),
                firebase: withoutFile(this.firebase, 'credentials_file'),
                title: this.testTitle,
                message: this.testMessage,
                apnToken: row.key === 'apn' ? this.apnToken : null,
                fcmToken: row.key === 'firebase' ? this.fcmToken : null,
            });
        } catch (error) {
            this.testResponse = { status: 'error', message: error?.message ?? 'The test could not be sent.' };
        }
        this.testTook = ((performance.now() - started) / 1000).toFixed(1);
    }

    /** `Configure::NotificationChannels`' save, without dropping the file shown in the sheet. */
    @task *saveAll() {
        try {
            yield this.fetch.post('settings/notification-channels-config', {
                apn: withoutFile(this.apn, 'private_key_file'),
                firebase: withoutFile(this.firebase, 'credentials_file'),
            });
            this.snapshot();
            this.notifications.success('Push settings saved.');
        } catch (error) {
            this.notifications.serverError(error);
        }
    }
}
