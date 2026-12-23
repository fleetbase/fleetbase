import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task, timeout } from 'ember-concurrency';
import { formatWhen } from '../../../utils/admin/operations';

const PAGE_SIZE = 50;

/**
 * MA2, Failed jobs: the failed queue jobs with their exception; a row opens
 * the exception and payload. Retry one or all, delete one, flush all (a
 * confirmed action). `admin/jobs/failed` (core-api PR C, `jobs`).
 */
export default class AdminJobsFailedComponent extends Component {
    @service fetch;
    @service notifications;
    @service adminCapabilities;
    @service adminConfirm;

    @tracked jobs = [];
    @tracked meta = null;
    @tracked query = '';
    @tracked page = 1;
    @tracked failed = false;
    @tracked selected = null;
    @tracked detail = null;
    @tracked flushing = false;

    constructor() {
        super(...arguments);
        if (this.isLive) {
            this.load.perform();
        }
    }

    get isLive() {
        return this.adminCapabilities.has('jobs');
    }

    get pendingDescription() {
        const count = this.args.count;
        const counted = count ? `${count.toLocaleString()} jobs have failed. ` : '';
        return `${counted}Each will be listed with its exception, to inspect, retry, delete or flush.`;
    }

    get rows() {
        return this.jobs.map((job) => ({
            job,
            id: job.uuid ?? job.id,
            // "DispatchOrder" for Fleetbase\FleetOps\Jobs\DispatchOrder; the full class is its title.
            name: String(job.name ?? '—')
                .split('\\')
                .pop(),
            className: job.name ?? '—',
            queue: job.queue ?? '—',
            failedAt: formatWhen(job.failed_at),
            exception: job.exception_summary ?? '',
        }));
    }

    get hasMore() {
        return this.meta && this.meta.current_page < this.meta.last_page;
    }

    @task({ restartable: true }) *load(more = false) {
        this.failed = false;
        try {
            const response = yield this.fetch.get('admin/jobs/failed', { page: this.page, limit: PAGE_SIZE, ...(this.query ? { query: this.query } : {}) });
            const list = response?.failed_jobs ?? [];
            this.jobs = more ? [...this.jobs, ...list] : list;
            this.meta = response?.meta ?? null;
        } catch {
            this.failed = true;
        }
    }

    @task({ restartable: true }) *search(event) {
        this.query = event.target.value;
        yield timeout(300);
        this.page = 1;
        yield this.load.perform();
    }

    @action more() {
        this.page += 1;
        this.load.perform(true);
    }

    @task *retry(row, event) {
        event?.stopPropagation?.();
        try {
            yield this.fetch.post('admin/jobs/failed/retry', { ids: [row.id] });
            this.jobs = this.jobs.filter((job) => (job.uuid ?? job.id) !== row.id);
            this.notifications.success(`${row.name} is back on the ${row.queue} queue.`);
            this.args.onCount?.();
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @task *retryAll() {
        try {
            yield this.fetch.post('admin/jobs/failed/retry', { all: true });
            this.notifications.success('Every failed job is back on its queue.');
            this.page = 1;
            yield this.load.perform();
            this.args.onCount?.();
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @task *remove(row, event) {
        event?.stopPropagation?.();
        try {
            yield this.fetch.delete(`admin/jobs/failed/${row.id}`);
            this.jobs = this.jobs.filter((job) => (job.uuid ?? job.id) !== row.id);
            if (this.selected?.id === row.id) {
                this.close();
            }
            this.notifications.success(`Deleted the failed ${row.name}.`);
            this.args.onCount?.();
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @task *open(row) {
        this.selected = row;
        this.detail = null;
        try {
            const response = yield this.fetch.get(`admin/jobs/failed/${row.id}`);
            this.detail = response?.failed_job ?? null;
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @action close() {
        this.selected = null;
        this.detail = null;
    }

    @action startFlush() {
        this.flushing = true;
    }

    @action closeFlush(result) {
        this.flushing = false;
        if (result?.flushed) {
            this.jobs = [];
            this.meta = null;
            this.args.onCount?.();
        }
    }

    @action async flush(token) {
        await this.fetch.post('admin/jobs/failed/flush', {}, { headers: this.adminConfirm.headers(token), rawError: true });
        return { flushed: true };
    }

    get payload() {
        const payload = this.detail?.payload;
        if (!payload) {
            return null;
        }
        return typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
    }
}
