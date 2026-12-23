import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task, timeout } from 'ember-concurrency';
import { formatWhen, formatDuration, toDate } from '../../../utils/admin/operations';

/** How often a running restore is asked for its steps. */
export const POLL_MS = 2000;

const STEP_TITLES = {
    verify: 'Download and check the file',
    safety_backup: 'Fresh backup of today',
    maintenance_on: 'Maintenance mode on',
    pause_jobs: 'Scheduler and queues paused',
    restore: 'Restore the database',
    migrate: 'Migrations and cache clear',
    resume_jobs: 'Scheduler and queues resumed',
    maintenance_off: 'Maintenance mode off',
};

/**
 * MR1, the result: a restore's steps as they run (`GET database-backups/restores/{id}`,
 * polled until it completes or fails). A failure keeps maintenance on and
 * offers the fresh backup taken first, or ending maintenance by hand.
 */
export default class AdminBackupsRestoreProgressComponent extends Component {
    @service fetch;
    @service router;
    @service adminConfirm;

    // The constructor sets it from @restore.
    @tracked restore;
    @tracked pollError = null;
    @tracked endingMaintenance = false;
    @tracked maintenanceEnded = false;

    constructor() {
        super(...arguments);
        this.restore = this.args.restore ?? null;
        if (this.restore?.id) {
            this.poll.perform();
        }
    }

    get status() {
        return this.restore?.status ?? 'queued';
    }

    get isDone() {
        return this.status === 'completed';
    }

    get isFailed() {
        return this.status === 'failed';
    }

    get steps() {
        return (this.restore?.steps ?? []).map((step) => {
            const started = toDate(step.started_at);
            const finished = toDate(step.finished_at);
            const took = started && finished ? formatDuration(finished - started) : null;
            let pill;
            switch (step.status) {
                case 'done':
                    pill = { tone: 'ok', label: took && finished - started >= 1000 ? `Done · ${took}` : 'Done' };
                    break;
                case 'running':
                    pill = { tone: 'info', label: step.message && /^\d+%$/.test(step.message) ? step.message : 'Running' };
                    break;
                case 'failed':
                    pill = { tone: 'crit', label: 'Failed' };
                    break;
                case 'skipped':
                    pill = { tone: 'neutral', label: 'Skipped' };
                    break;
                default:
                    pill = { tone: 'neutral', label: 'Waiting', dot: false };
            }
            return { key: step.key, title: step.title ?? STEP_TITLES[step.key] ?? step.key, message: step.message, pill: { dot: true, ...pill } };
        });
    }

    get failedStep() {
        return this.steps.find((step) => step.pill.tone === 'crit') ?? null;
    }

    get took() {
        const started = toDate(this.restore?.steps?.[0]?.started_at ?? this.restore?.created_at);
        const finished = toDate([...(this.restore?.steps ?? [])].reverse().find((step) => step.finished_at)?.finished_at);
        return started && finished ? formatDuration(finished - started) : null;
    }

    get safetyRun() {
        return this.args.safetyRun?.(this.restore) ?? null;
    }

    get safetyLabel() {
        const run = this.safetyRun;
        return run?.started_at ? `Restore the fresh backup (${formatWhen(run.started_at, { utc: true })})` : 'Restore the fresh backup';
    }

    @task *poll() {
        while (this.restore?.id && !this.isDone && !this.isFailed) {
            yield timeout(POLL_MS);
            try {
                const response = yield this.fetch.get(`database-backups/restores/${this.restore.id}`);
                this.restore = response?.restore ?? this.restore;
                this.pollError = null;
            } catch (error) {
                // Maintenance mode can answer 503 for a moment; keep asking.
                this.pollError = error?.message ?? 'The restore did not answer; still trying.';
            }
        }
    }

    @action restoreSafety() {
        this.args.onRestoreRun?.(this.safetyRun);
    }

    @action endMaintenance() {
        this.endingMaintenance = true;
    }

    @action closeEndMaintenance(result) {
        this.endingMaintenance = false;
        if (result?.ended) {
            this.maintenanceEnded = true;
        }
    }

    @action async submitEndMaintenance(token) {
        await this.fetch.post(`database-backups/restores/${this.restore.id}/maintenance-off`, {}, { headers: this.adminConfirm.headers(token), rawError: true });
        return { ended: true };
    }

    @action openAuditLog() {
        return this.router.transitionTo('console.admin.virtual', 'maintenance', { queryParams: { view: 'audit-log' } });
    }
}
