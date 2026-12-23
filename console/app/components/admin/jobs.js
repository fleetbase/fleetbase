import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';
import { heartbeatStatus } from '../../utils/admin/operations';

/**
 * MA2: Jobs and schedule. The schedule monitor with a heartbeat, a stale state
 * per task and Run now; Failed jobs (inspect, retry, delete, flush); Queues
 * (depth per queue, the worker's heartbeat). The new parts wait on core-api
 * PR C (`schedule_run`, `jobs`).
 */
export default class AdminJobsComponent extends Component {
    @service fetch;
    @service adminNavigation;
    @tracked failedCount = null;

    constructor() {
        super(...arguments);
        this.loadCount.perform();
    }

    get tabs() {
        return [
            { id: 'schedule', label: 'Scheduled tasks', count: this.args.tasks?.length || null },
            { id: 'failed', label: 'Failed jobs', count: this.failedCount ? this.failedCount.toLocaleString() : null },
            { id: 'queues', label: 'Queues' },
        ];
    }

    get currentTab() {
        return ['failed', 'queues'].includes(this.args.tab) ? this.args.tab : 'schedule';
    }

    /** Today the count comes from the admin metrics, before the list does. */
    @task *loadCount() {
        const metric = yield this.fetch.get('metrics/admin/kpis/failed-jobs').catch(() => null);
        this.failedCount = metric ? Number(metric.value ?? 0) : null;
        // After a yield: the rail has already read the badges in this render.
        this.updateBadge();
    }

    updateBadge() {
        const status = heartbeatStatus(this.args.tasks ?? []);
        const stale = status === 'warning' || status === 'critical';
        this.adminNavigation.setBadge('jobs-and-schedule', stale ? { count: '!', tone: 'crit', title: 'The scheduler is not running' } : null);
    }
}
