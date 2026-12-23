import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import { formatWhen, formatDay, formatAge, formatBytes, formatDuration, ageMs, newestStart, heartbeatStatus, BACKUP_INTERVALS } from '../../../utils/admin/operations';

const STATUS = {
    completed: { label: 'Completed', tone: 'ok' },
    failed: { label: 'Failed', tone: 'crit' },
    running: { label: 'Running', tone: 'info' },
    pending: { label: 'Queued', tone: 'neutral' },
    queued: { label: 'Queued', tone: 'neutral' },
};

/**
 * MA1: the backup runs. A stale banner names its cause and links to it; each
 * completed run offers Download (a signed URL), Verify and Restore…, each
 * waiting on its core-api PR C capability.
 */
export default class AdminBackupsRunsComponent extends Component {
    @service fetch;
    @service notifications;
    @service router;
    @service adminCapabilities;

    @tracked restoring = null;
    @tracked verified = {};

    get canDownload() {
        return this.adminCapabilities.has('backup_download');
    }

    get canVerify() {
        return this.adminCapabilities.has('backup_verify');
    }

    get canRestore() {
        return this.adminCapabilities.has('backup_restore');
    }

    get downloadNote() {
        return this.canDownload ? 'Download through a link that expires' : this.adminCapabilities.note('backup_download');
    }

    get verifyNote() {
        return this.canVerify ? 'Check the file: it opens, its checksum matches and its tables are there' : this.adminCapabilities.note('backup_verify');
    }

    get restoreNote() {
        return this.canRestore ? 'Restore this backup, with safeguards' : this.adminCapabilities.note('backup_restore');
    }

    get rows() {
        return (this.args.runs ?? []).map((run) => {
            const status = run.pruned_at ? { label: 'Pruned', tone: 'neutral' } : (STATUS[run.status] ?? { label: run.status ?? '—', tone: 'neutral' });
            const check = this.verified[run.id];
            return {
                run,
                id: run.id,
                started: formatWhen(run.started_at, { utc: true }),
                database: run.connection ?? run.database ?? '—',
                size: formatBytes(run.size_bytes),
                took: formatDuration(run.duration_ms),
                status: check ? (check.ok ? { label: 'Verified', tone: 'ok' } : { label: 'Check failed', tone: 'crit' }) : status,
                statusTitle: check ? check.summary : run.error,
                isRestorable: run.status === 'completed' && !run.pruned_at,
            };
        });
    }

    /** Why backups are behind, with a way there: the scheduler stopped, backups are off, or the last run failed. */
    get callout() {
        const settings = this.args.settings;
        if (!settings || !this.args.loaded) {
            return null;
        }
        if (!settings.enabled) {
            return { tone: 'warn', text: 'Scheduled backups are off: only Run backup now makes one.', link: 'Turn them on', go: 'settings' };
        }
        const lastGood = this.args.lastSuccess?.completed_at ?? this.args.runs?.find((run) => run.status === 'completed')?.completed_at;
        const interval = BACKUP_INTERVALS[settings.frequency] ?? BACKUP_INTERVALS.daily;
        const age = ageMs(lastGood);
        const isStale = age === null || age > interval + 2 * 60 * 60 * 1000;
        const newest = this.args.runs?.[0];
        if (isStale) {
            const since = lastGood ? `No successful backup for ${formatAge(lastGood)}` : 'No backup has succeeded yet';
            if (heartbeatStatus(this.args.tasks) !== 'ok' && this.args.tasks?.length) {
                return { tone: 'crit', text: `${since}: the scheduler has not run since ${formatDay(newestStart(this.args.tasks))}.`, link: 'Open Jobs and schedule', go: 'jobs' };
            }
            if (newest?.status === 'failed') {
                return { tone: 'crit', text: `${since}: the last run failed${newest.error ? ` (${newest.error})` : ''}.`, link: 'Check the storage settings', go: 'settings' };
            }
            return { tone: 'crit', text: `${since}.`, link: 'Open Jobs and schedule', go: 'jobs' };
        }
        if (newest?.status === 'failed') {
            return { tone: 'warn', text: `The last run failed${newest.error ? `: ${newest.error}` : '.'}` };
        }
        return null;
    }

    @action follow(go) {
        if (go === 'jobs') {
            return this.router.transitionTo('console.admin.schedule-monitor');
        }
        return this.args.onSettings?.();
    }

    @task *download(run) {
        try {
            const response = yield this.fetch.get(`database-backups/runs/${run.id}/download`);
            if (response?.url) {
                window.open(response.url, '_blank', 'noopener');
            }
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @task *verify(run) {
        try {
            const { verification } = yield this.fetch.post(`database-backups/runs/${run.id}/verify`, {});
            const ok = verification?.ok === true;
            const summary = ok
                ? `File checked: ${formatBytes(verification.size)}, ${verification.tables ?? '?'} tables, checksum ${String(verification.checksum ?? '').slice(0, 12)}`
                : `File check failed: ${(verification?.issues ?? []).join('; ') || 'unknown problem'}`;
            this.verified = { ...this.verified, [run.id]: { ok, summary } };
            if (ok) {
                this.notifications.success(summary);
            } else {
                this.notifications.warning(summary);
            }
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @action restore(run) {
        this.restoring = run;
    }

    @action closeRestore(result) {
        this.restoring = null;
        if (result) {
            this.args.onRefresh?.();
        }
    }

    /** "Restore the fresh backup" after a failure: a new flow on that run (keyed by run, so the old one goes). */
    @action restoreRun(run) {
        this.restoring = run ?? null;
    }

    /** The flow open now, as a list keyed by run id. */
    get restoringList() {
        return this.restoring ? [this.restoring] : [];
    }
}
