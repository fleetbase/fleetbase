import ConfigureFilesystemComponent from '../configure/filesystem';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';

const DISKS = {
    local: 'Local (server disk)',
    public: 'Public (server disk, web served)',
    s3: 'Amazon S3',
    gcs: 'Google Cloud Storage',
};

const DISK_SUBS = {
    local: 'Kept on the API server’s own disk',
    public: 'Kept on the API server’s disk, served from /storage',
    s3: 'Kept in an S3 bucket',
    gcs: 'Kept in a Google Cloud Storage bucket',
};

/** Each disk's own text fields: `[key, label, sub, placeholder]`. */
const DISK_FIELDS = {
    s3: [
        ['s3Bucket', 'Bucket', 'Where files are kept', 'fleetbase-files'],
        ['s3Url', 'URL', 'Public URL files are served from', 'https://cdn.example.com'],
        ['s3Endpoint', 'Endpoint', 'For S3-compatible storage', 'https://s3.example.com'],
    ],
    gcs: [['gcsBucket', 'Bucket', 'Where files are kept', 'fleetbase-files']],
};

const LABELS = {
    driver: 'Default disk',
    gcsCredentialsFileId: 'Service account key',
    ...Object.fromEntries(Object.values(DISK_FIELDS).flatMap((fields) => fields.map(([key, label]) => [key, label]))),
};

/**
 * Platform › Storage: the default disk as a select row, its fields as rows,
 * the existing test as a Test button with its result inline, and a save bar
 * that names what changed. S3 keys are the AWS keys from Services.
 *
 * Keeps `Configure::Filesystem`'s endpoints and payload (this extends it).
 */
export default class AdminStorageSettingsComponent extends ConfigureFilesystemComponent {
    @tracked saved = null;
    @tracked aws = null;
    @tracked testedDisk = null;
    savedFile = null;

    constructor() {
        super(...arguments);
        document.addEventListener('keydown', this.saveShortcut);
        this.fetch
            .get('settings/services-config')
            .then((config) => {
                this.aws = { region: config?.awsRegion, configured: Boolean(config?.awsKey) };
            })
            .catch(() => null);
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

    /** `Configure::Filesystem`'s load, then the save bar's baseline. */
    @action loadConfigValues() {
        this.isLoading = true;
        return this.fetch
            .get('settings/filesystem-config')
            .then((response) => {
                this.setConfigValues(response);
                this.snapshot();
            })
            .finally(() => {
                this.isLoading = false;
            });
    }

    get keys() {
        return ['driver', 'gcsCredentialsFileId', ...Object.values(DISK_FIELDS).flatMap((fields) => fields.map(([key]) => key))];
    }

    get isFirstLoad() {
        return this.isLoading && !this.saved;
    }

    get diskOptions() {
        const keys = this.disks?.length ? this.disks : Object.keys(DISKS);
        return keys.map((key) => ({ key, label: DISKS[key] ?? key }));
    }

    get diskName() {
        return DISKS[this.driver] ?? this.driver;
    }

    get diskSub() {
        return DISK_SUBS[this.driver] ?? 'Where uploaded files are kept';
    }

    get fields() {
        return (DISK_FIELDS[this.driver] ?? []).map(([key, label, sub, placeholder]) => ({ key, label, sub, placeholder, value: this[key] }));
    }

    get isS3() {
        return this.driver === 's3';
    }

    get isGcs() {
        return this.driver === 'gcs';
    }

    /** The test's outcome, only while the disk it ran against is still the one chosen. */
    get testResult() {
        if (!this.testResponse || this.testedDisk !== this.driver) {
            return null;
        }
        const passed = this.testResponse.status !== 'error';
        return { passed, label: passed ? 'Passed' : 'Failed', tone: passed ? 'ok' : 'crit', message: this.testResponse.message };
    }

    get changes() {
        if (!this.saved) {
            return [];
        }
        return this.keys.filter((key) => JSON.stringify(this[key] ?? null) !== JSON.stringify(this.saved[key] ?? null)).map((key) => LABELS[key] ?? key);
    }

    get summary() {
        return `${this.changes.length} unsaved · ${this.changes.join(', ')}`;
    }

    snapshot() {
        this.saved = Object.fromEntries(this.keys.map((key) => [key, this[key] ?? null]));
        this.savedFile = this.gcsCredentialsFile ?? null;
    }

    @action set(key, event) {
        this[key] = event?.target ? event.target.value : event;
    }

    @action selectDisk(event) {
        this.setDriver(event.target.value);
    }

    @action discard() {
        for (const key of this.keys) {
            this[key] = this.saved[key];
        }
        this.gcsCredentialsFile = this.savedFile;
    }

    /** `Configure::Filesystem`'s test: writes a test file to the chosen disk, saved or not. */
    @task *runTest() {
        const disk = this.driver;
        try {
            this.testResponse = yield this.fetch.post('settings/test-filesystem-config', { disk });
        } catch (error) {
            this.testResponse = { status: 'error', message: error?.message ?? 'The test could not run.' };
        }
        this.testedDisk = disk;
    }

    /** `Configure::Filesystem`'s save, then the bar clears. */
    @task *saveAll() {
        try {
            yield this.fetch.post('settings/filesystem-config', {
                driver: this.driver,
                s3: {
                    bucket: this.s3Bucket,
                    url: this.s3Url,
                    endpoint: this.s3Endpoint,
                },
                gcsCredentialsFileId: this.gcsCredentialsFileId,
                gcsBucket: this.gcsBucket,
            });
            this.snapshot();
            this.notifications.success('Filesystem configuration saved.');
        } catch (error) {
            this.notifications.serverError(error);
        }
    }
}
