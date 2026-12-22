import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import { format } from 'date-fns';
import { formatWhen, formatDay, formatBytes, toDate } from '../../../utils/admin/operations';

/**
 * MR1: restore a backup, as one `Admin::Flow`.
 *
 * Choose (the run, where it goes, the file checked) → Preview (the safeguards,
 * all on: a fresh backup first, maintenance mode, paused jobs; and what is
 * lost) → Confirm (a typed phrase and the admin's 2FA code) → the restore's
 * steps as they run. A failure leaves maintenance on and offers the fresh
 * backup. `POST database-backups/restores` (core-api PR C, `backup_restore`).
 */
export default class AdminBackupsRestoreComponent extends Component {
    @service fetch;
    @service adminCapabilities;
    @service adminConfirm;

    @tracked target = 'this';
    // The constructor names it after the run's database.
    @tracked databaseName;
    @tracked verification = null;
    @tracked verifyError = null;

    constructor() {
        super(...arguments);
        this.databaseName = `${this.database}_restore_${format(new Date(), 'yyyyMMdd')}`;
        if (this.canVerify) {
            this.verify.perform();
        }
    }

    get run() {
        return this.args.run ?? {};
    }

    get canVerify() {
        return this.adminCapabilities.has('backup_verify');
    }

    get database() {
        return this.run.database ?? this.run.connection ?? 'database';
    }

    get connection() {
        return this.run.connection ?? this.database;
    }

    get title() {
        return `Restore from ${formatWhen(this.run.started_at, { utc: true })}`;
    }

    get runLine() {
        return [formatBytes(this.run.size_bytes), `taken ${formatWhen(this.run.started_at, { utc: true })} UTC`, this.run.disk].filter(Boolean).join(' · ');
    }

    /** "restore fleetbase 2 Dec" */
    get phrase() {
        return `restore ${this.database} ${formatDay(this.run.started_at, { utc: true })}`;
    }

    get isNew() {
        return this.target === 'new';
    }

    /** The file check on Choose: running, passed, failed, or left to the restore's own first step. */
    get check() {
        if (this.verify.isRunning) {
            return { tone: 'info', icon: 'spinner', text: 'Checking the file…' };
        }
        if (this.verifyError) {
            return { tone: 'crit', icon: 'triangle-exclamation', text: `The file could not be checked: ${this.verifyError}` };
        }
        const verification = this.verification;
        if (verification) {
            if (verification.ok) {
                const parts = [
                    formatBytes(verification.size),
                    verification.tables ? `${verification.tables} tables` : null,
                    verification.app_version ? `from ${verification.app_version}` : null,
                ].filter(Boolean);
                return { tone: 'ok', icon: 'circle-check', text: `File checked: it opens and its checksum matches (${parts.join(', ')}).` };
            }
            return { tone: 'crit', icon: 'triangle-exclamation', text: `The file failed its check: ${(verification.issues ?? []).join('; ') || 'unknown problem'}.` };
        }
        return { tone: 'warn', icon: 'circle-info', text: `The restore checks the file before anything changes. ${this.adminCapabilities.note('backup_verify')}` };
    }

    /** Choose continues once the file is not known to be bad and a new database has a name. */
    get canContinue() {
        if (this.verify.isRunning || this.verifyError || this.verification?.ok === false) {
            return false;
        }
        return !this.isNew || /^[A-Za-z0-9_]+$/.test(this.databaseName.trim());
    }

    /** Twice the backup's own time, at least a minute. */
    get estimate() {
        const minutes = Math.max(1, Math.ceil((Number(this.run.duration_ms ?? 0) * 2) / 60000));
        return `≈ ${minutes} min`;
    }

    get lostSince() {
        return formatWhen(this.run.started_at, { utc: true });
    }

    get confirmNote() {
        return this.isNew
            ? `${this.database} is restored into a new database, ${this.databaseName.trim()}. This instance keeps running on its own data, in maintenance mode while the file is read.`
            : `Everything written since ${this.lostSince} is replaced. Everyone is signed out and the API answers 503 until the restore finishes.`;
    }

    @task *verify() {
        this.verifyError = null;
        try {
            const response = yield this.fetch.post(`database-backups/runs/${this.run.id}/verify`, {});
            this.verification = response?.verification ?? null;
        } catch (error) {
            this.verifyError = error?.message ?? error?.errors?.[0] ?? 'the server did not answer';
        }
    }

    @action setTarget(target) {
        this.target = target;
    }

    @action setDatabaseName(event) {
        this.databaseName = event.target.value;
    }

    @action async submit(token) {
        const payload = {
            run: this.run.id,
            target: this.target,
            safety_backup: true,
            maintenance_mode: true,
            pause_jobs: true,
            phrase: this.phrase,
        };
        if (this.isNew) {
            payload.database = this.databaseName.trim();
        }
        const response = await this.fetch.post('database-backups/restores', payload, { headers: this.adminConfirm.headers(token), rawError: true });
        return { restore: response?.restore ?? null };
    }

    /** The run a failed restore offers back: `safety_run` may be the run or its id. */
    @action safetyRun(restore) {
        const safety = restore?.safety_run;
        if (!safety) {
            return null;
        }
        if (typeof safety === 'object') {
            return safety;
        }
        return (
            (this.args.runs ?? []).find((run) => run.id === safety) ?? {
                id: safety,
                connection: this.connection,
                database: this.database,
                started_at: toDate(restore.created_at)?.toISOString(),
            }
        );
    }
}
