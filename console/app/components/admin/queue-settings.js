import ConfigureQueueComponent from '../configure/queue';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';
import { loadHealthChecks } from '../../utils/admin/health-check';

const DRIVERS = {
    sync: 'Sync (no worker)',
    database: 'Database',
    redis: 'Redis',
    beanstalkd: 'Beanstalkd',
    sqs: 'Amazon SQS',
    null: 'Null (jobs are dropped)',
};

/** Each driver's own fields: `[key, label, sub]`. */
const DRIVER_FIELDS = {
    beanstalkd: [
        ['beanstalkdHost', 'Host', 'Beanstalkd server'],
        ['beanstalkdQueue', 'Queue', 'Tube jobs are put on'],
    ],
    sqs: [
        ['sqsPrefix', 'Prefix', 'Queue URL prefix, with the account id'],
        ['sqsQueue', 'Queue', 'Queue name'],
        ['sqsSuffix', 'Suffix', 'Appended to the queue name'],
    ],
};

const LABELS = { driver: 'Driver', ...Object.fromEntries(Object.values(DRIVER_FIELDS).flatMap((fields) => fields.map(([key, label]) => [key, label]))) };

/**
 * Platform › Infrastructure › Queue: the driver and its connection as rows,
 * the worker's state from the live health checks, a test that pushes a
 * message onto the chosen connection, and a save bar that names what changed.
 *
 * Keeps `Configure::Queue`'s endpoints and payload (this extends it).
 */
export default class AdminQueueSettingsComponent extends ConfigureQueueComponent {
    @service adminCapabilities;

    @tracked saved = null;
    @tracked health = null;
    @tracked testedDriver = null;

    constructor() {
        super(...arguments);
        document.addEventListener('keydown', this.saveShortcut);
        loadHealthChecks(this.fetch, this.adminCapabilities, ['queue']).then((checks) => {
            if (!this.isDestroying && !this.isDestroyed) {
                this.health = checks;
            }
        });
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

    /** `Configure::Queue`'s load, then the save bar's baseline. */
    @action loadConfigValues() {
        this.isLoading = true;
        return this.fetch
            .get('settings/queue-config')
            .then((response) => {
                this.setConfigValues(response);
                this.snapshot();
            })
            .finally(() => {
                this.isLoading = false;
            });
    }

    get keys() {
        return ['driver', ...Object.values(DRIVER_FIELDS).flatMap((fields) => fields.map(([key]) => key))];
    }

    get isFirstLoad() {
        return this.isLoading && !this.saved;
    }

    get driverOptions() {
        const keys = this.connections?.length ? this.connections : Object.keys(DRIVERS);
        return keys.map((key) => ({ key, label: DRIVERS[key] ?? key }));
    }

    get driverName() {
        return DRIVERS[this.driver] ?? this.driver;
    }

    get driverSub() {
        if (this.driver === 'sync') {
            return 'Jobs run inside the request that starts them';
        }
        return 'Where jobs wait for a worker';
    }

    get fields() {
        return (DRIVER_FIELDS[this.driver] ?? []).map(([key, label, sub]) => ({ key, label, sub, value: this[key] }));
    }

    get worker() {
        return this.health?.queue ?? null;
    }

    get hasLiveChecks() {
        return this.adminCapabilities.has('health');
    }

    get pendingNote() {
        return this.adminCapabilities.note('health');
    }

    /** The test's outcome, only while the driver it ran against is still the one chosen. */
    get testResult() {
        if (!this.testResponse || this.testedDriver !== this.driver) {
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
    }

    @action set(key, event) {
        this[key] = event?.target ? event.target.value : event;
    }

    @action selectDriver(event) {
        this.setDriver(event.target.value);
    }

    @action discard() {
        for (const key of this.keys) {
            this[key] = this.saved[key];
        }
    }

    /** `Configure::Queue`'s test: pushes a message onto the chosen connection, saved or not. */
    @task *runTest() {
        const driver = this.driver;
        try {
            this.testResponse = yield this.fetch.post('settings/test-queue-config', { queue: driver });
        } catch (error) {
            this.testResponse = { status: 'error', message: error?.message ?? 'The test could not run.' };
        }
        this.testedDriver = driver;
    }

    /** `Configure::Queue`'s save, then the bar clears. */
    @task *saveAll() {
        try {
            yield this.fetch.post('settings/queue-config', {
                driver: this.driver,
                sqs: {
                    prefix: this.sqsPrefix,
                    queue: this.sqsQueue,
                    suffix: this.sqsSuffix,
                },
                beanstalkd: {
                    host: this.beanstalkdHost,
                    queue: this.beanstalkdQueue,
                },
            });
            this.snapshot();
            this.notifications.success('Queue configuration saved.');
        } catch (error) {
            this.notifications.serverError(error);
        }
    }
}
