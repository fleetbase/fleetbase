import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import { formatWhen, describeCron, taskState, newestStart, heartbeatStatus } from '../../../utils/admin/operations';

const ORDER = { failed: 0, stale: 1, running: 2, never: 3, ok: 4 };

/**
 * MA2, Scheduled tasks: each monitored task with its cadence, last run and
 * state (stale from its cron expression until the server sends `is_stale`),
 * and Run now (`POST schedule-monitor/{id}/run`, PR C `schedule_run`).
 */
export default class AdminJobsScheduleComponent extends Component {
    @service fetch;
    @service notifications;
    @service adminCapabilities;
    @tracked started = {};

    get canRun() {
        return this.adminCapabilities.has('schedule_run');
    }

    get runNote() {
        return this.canRun ? 'Run this task now, outside its schedule' : this.adminCapabilities.note('schedule_run');
    }

    get rows() {
        const now = Date.now();
        return (this.args.tasks ?? [])
            .map((item, index) => {
                const cadence = describeCron(item.cron_expression);
                const state = taskState(item, now);
                return {
                    task: item,
                    index,
                    id: item.id,
                    name: item.name,
                    runs: cadence.label,
                    expression: [item.cron_expression, item.timezone].filter(Boolean).join(' · '),
                    lastRun: formatWhen(item.last_started_at),
                    state,
                    stateTitle: state.id === 'failed' ? `Last failed ${formatWhen(item.last_failed_at)}` : item.next_run_at ? `Next run ${formatWhen(item.next_run_at)}` : null,
                };
            })
            .sort((a, b) => ORDER[a.state.id] - ORDER[b.state.id] || a.index - b.index);
    }

    /** The scheduler's heartbeat: the newest start across every task. */
    get heartbeat() {
        const status = heartbeatStatus(this.args.tasks ?? []);
        if (status === 'ok' || status === 'unknown') {
            return null;
        }
        return { tone: status === 'critical' ? 'crit' : 'warn', since: formatWhen(newestStart(this.args.tasks)) };
    }

    @task *run(row, event) {
        event?.stopPropagation?.();
        try {
            yield this.fetch.post(`schedule-monitor/${row.id}/run`, {});
            this.started = { ...this.started, [row.id]: true };
            this.notifications.success(`Started ${row.name}. Its run shows in the logs when it finishes.`);
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @action open(row) {
        this.args.onOpenLogs?.(row.task);
    }

    @action stop(event) {
        event.stopPropagation();
    }
}
