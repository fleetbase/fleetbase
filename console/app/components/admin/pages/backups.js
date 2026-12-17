import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import { BACKUP_FREQUENCY_LABELS } from '../../../utils/admin/operations';

const TABS = [
    { id: 'runs', label: 'Runs' },
    { id: 'settings', label: 'Schedule and storage' },
];

/**
 * MA1: Maintenance › Backups. Runs first, each with Download, Verify and
 * Restore… (the guided restore, MR1); the schedule and storage second.
 */
export default class AdminPagesBackupsComponent extends Component {
    @service fetch;
    @service notifications;

    @tracked settings = null;
    @tracked lastSuccess = null;
    @tracked runs = [];
    @tracked tasks = [];
    @tracked loaded = false;

    tabs = TABS;

    constructor() {
        super(...arguments);
        this.load.perform();
    }

    get currentTab() {
        // Search opens a page on a section: its settings rows name the tab.
        const wanted = this.args.controller?.tab ?? (this.args.controller?.section === 'Schedule and storage' ? 'settings' : null);
        return TABS.some((tab) => tab.id === wanted) ? wanted : TABS[0].id;
    }

    get isRuns() {
        return this.currentTab === 'runs';
    }

    /** "Daily · s3 · mysql, storefront, sandbox" */
    get description() {
        const settings = this.settings;
        if (!settings) {
            return 'Database backups, their schedule and storage, and restore';
        }
        if (!settings.enabled) {
            return ['Scheduled backups off', settings.disk].filter(Boolean).join(' · ');
        }
        return [BACKUP_FREQUENCY_LABELS[settings.frequency] ?? settings.frequency, settings.disk, (settings.connections ?? []).join(', ')].filter(Boolean).join(' · ');
    }

    @task *load() {
        const quiet = (promise) => promise.catch(() => null);
        const [settings, runs, tasks] = yield Promise.all([
            quiet(this.fetch.get('database-backups/settings')),
            quiet(this.fetch.get('database-backups/runs', { limit: 25 })),
            quiet(this.fetch.get('schedule-monitor/tasks')),
        ]);
        this.settings = settings?.settings ?? null;
        this.lastSuccess = settings?.last_success ?? null;
        this.runs = runs?.runs ?? [];
        this.tasks = Array.isArray(tasks) ? tasks : [];
        this.loaded = true;
    }

    @task *runNow() {
        try {
            yield this.fetch.post('database-backups/run', {});
            this.notifications.success('Backup queued. It runs in the background; Refresh shows its progress.');
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @action refresh() {
        return this.load.perform();
    }

    @action showSettings() {
        this.args.controller?.setTab?.('settings');
    }
}
