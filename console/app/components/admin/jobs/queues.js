import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';
import { formatWhen, formatAge } from '../../../utils/admin/operations';

/** A queue this deep is behind. */
export const BACKLOG_WARN = 1000;

/**
 * MA2, Queues: depth per queue and the worker's heartbeat
 * (`GET admin/jobs/queues`, core-api PR C `jobs`).
 */
export default class AdminJobsQueuesComponent extends Component {
    @service fetch;
    @service adminCapabilities;

    @tracked queues = [];
    @tracked worker = null;
    @tracked failed = false;
    @tracked loaded = false;

    constructor() {
        super(...arguments);
        if (this.isLive) {
            this.load.perform();
        }
    }

    get isLive() {
        return this.adminCapabilities.has('jobs');
    }

    get rows() {
        return this.queues.map((queue) => {
            const size = Number(queue.size ?? 0);
            return {
                name: queue.name,
                connection: queue.connection ?? '—',
                size: size.toLocaleString(),
                state: size >= BACKLOG_WARN ? { tone: 'warn', label: 'Backlog' } : size > 0 ? { tone: 'info', label: 'Working' } : { tone: 'ok', label: 'Empty' },
            };
        });
    }

    get heartbeat() {
        const worker = this.worker;
        if (!worker) {
            return null;
        }
        if (worker.alive) {
            const age = formatAge(worker.last_heartbeat_at);
            return { tone: 'ok', icon: 'circle-check', text: `A queue worker is running${age ? `: last heartbeat ${age} ago` : ''}.` };
        }
        return {
            tone: 'crit',
            icon: 'triangle-exclamation',
            text: worker.last_heartbeat_at
                ? `No queue worker has reported since ${formatWhen(worker.last_heartbeat_at)}. Jobs wait until one runs (queue:work or Horizon).`
                : 'No queue worker has reported. Jobs wait until one runs (queue:work or Horizon).',
        };
    }

    @task *load() {
        this.failed = false;
        try {
            const response = yield this.fetch.get('admin/jobs/queues');
            this.queues = response?.queues ?? [];
            this.worker = response?.worker ?? null;
        } catch {
            this.failed = true;
        } finally {
            this.loaded = true;
        }
    }
}
