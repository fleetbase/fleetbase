import Component from '@glimmer/component';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';

/** The figures the stats row shows, as `metrics/admin/kpis/{slug}` names them. */
export const ADMIN_STATS = [
    { slug: 'organizations-total', label: 'Organizations', detail: 'new' },
    { slug: 'users-total', label: 'Users', detail: 'new' },
    { slug: 'failed-jobs', label: 'Failed jobs', detail: 'failed' },
    { slug: 'organizations-attention', label: 'Pending attention', detail: 'onboarding' },
];

const number = new Intl.NumberFormat();

/** What a KPI reads as on its card: its value, a line under it and a tone. */
export function statCard(stat, metric) {
    if (!metric) {
        return { ...stat, value: '—', note: 'Unavailable', tone: 'neutral' };
    }

    const current = Number(metric.sparkline?.data?.[1] ?? 0);
    const notes = {
        new: `+${number.format(current)} in 30 days`,
        failed: `${number.format(current)} in 30 days`,
        onboarding: current ? `${number.format(current)} new without onboarding` : 'All onboarded',
    };
    const tone = metric.status === 'danger' ? 'danger' : metric.status === 'warning' ? 'warning' : metric.status === 'success' ? 'ok' : 'neutral';

    return { ...stat, value: number.format(Number(metric.value ?? 0)), note: notes[stat.detail], tone };
}

/**
 * `AdminStats` — the row of platform figures over the admin organizations
 * list on the canvas (J4): organizations, users, failed jobs, and
 * organizations that need attention. A figure that fails to load reads "—".
 */
export default class AdminStatsComponent extends Component {
    @service fetch;

    constructor() {
        super(...arguments);
        this.load.perform();
    }

    get cards() {
        const metrics = this.load.lastSuccessful?.value ?? {};
        return ADMIN_STATS.map((stat) => (this.load.isRunning && !(stat.slug in metrics) ? { ...stat, isLoading: true } : statCard(stat, metrics[stat.slug])));
    }

    @task *load() {
        const entries = yield Promise.all(
            ADMIN_STATS.map(({ slug }) =>
                this.fetch.get(`metrics/admin/kpis/${slug}`).then(
                    (metric) => [slug, metric],
                    () => [slug, null]
                )
            )
        );
        return Object.fromEntries(entries);
    }
}
