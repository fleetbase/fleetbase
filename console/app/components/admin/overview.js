import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import { formatWhen, formatDay, formatAge, formatBytes, ageMs, toDate, taskState, newestStart, heartbeatStatus, STATUS_TONES, BACKUP_INTERVALS } from '../../utils/admin/operations';

const MAIL_DRIVERS = { ses: 'Amazon SES', smtp: 'SMTP', mailgun: 'Mailgun', postmark: 'Postmark', sendgrid: 'SendGrid', log: 'Log only', array: 'Discarded' };

/** Where each check's action goes. A route page, or a panel page (`[group, view, query?]`). */
const DESTINATIONS = {
    jobs: { route: 'console.admin.schedule-monitor' },
    failedJobs: { route: 'console.admin.schedule-monitor', query: { tab: 'failed' } },
    backups: { panel: ['maintenance', 'backups'] },
    infrastructure: { panel: ['platform', 'infrastructure'] },
    messaging: { panel: ['platform', 'messaging'] },

    updates: { panel: ['maintenance', 'updates'] },
};

/**
 * OV1: the System admin Overview. Health checks lead, with what needs
 * attention beside them and the platform's figures in a strip above.
 *
 * Health comes from `GET admin/health` (core-api PR C). Until the server has
 * it, the page checks what it can already know: the scheduler's heartbeat
 * from the schedule monitor, failed jobs, the newest backup against its
 * schedule, and the version; the live checks (queue worker, a mail test, a
 * storage write, the realtime socket) wait on PR C.
 */
export default class AdminOverviewComponent extends Component {
    @service fetch;
    @service router;
    @service notifications;
    @service adminCapabilities;
    @service adminNavigation;

    @tracked health = null;
    @tracked tasks = [];
    @tracked backups = null;
    // Assigned with `backups`, and read only once `backups` has settings.
    @tracked runs;
    @tracked updates = null;
    @tracked diagnostics = [];
    @tracked risks = [];
    @tracked gaps = [];
    @tracked kpis = {};
    @tracked checkedAt = null;
    @tracked now = Date.now();

    constructor() {
        super(...arguments);
        this.load.perform();
    }

    get isLive() {
        return this.adminCapabilities.has('health');
    }

    get isLoading() {
        return this.load.isRunning && !this.checkedAt;
    }

    get checkedLabel() {
        const age = formatAge(this.checkedAt, this.now);
        return age ? `checked ${age === '0 s' ? 'just now' : `${age} ago`}` : null;
    }

    /** The figures (strip). */
    get figures() {
        const figure = (key, label, foot) => {
            const metric = this.kpis[key];
            const recent = metric?.sparkline?.data?.[1];
            return {
                key,
                label,
                value: metric ? Number(metric.value ?? 0).toLocaleString() : '—',
                foot: foot ?? (recent !== undefined ? `+${Number(recent).toLocaleString()} in 30 days` : ''),
            };
        };
        return [
            figure('organizations-total', 'Organizations'),
            figure('users-total', 'Users'),
            figure('active-admins', 'Active admins', 'system admins'),
            figure('suspicious-activity', 'Suspicious activity', '30 days'),
        ];
    }

    /** Checks as rows: `{ key, title, detail, status, label, tone, action?, pending? }`. */
    get checks() {
        if (this.isLive && this.health) {
            return (this.health.checks ?? []).map((check) => ({
                key: check.key,
                title: check.title,
                detail: check.summary ?? check.detail ?? '',
                hint: check.summary && check.detail ? check.detail : null,
                status: check.status,
                label: LIVE_LABELS[check.status] ?? check.status,
                metric: formatMetric(check.metric),
                tone: STATUS_TONES[check.status] ?? 'neutral',
                action: check.action ? { label: check.action.label, route: check.action.route, url: check.action.url } : null,
            }));
        }
        return [this.schedulerCheck, this.failedJobsCheck, this.queueCheck, this.backupsCheck, this.mailCheck, this.storageCheck, this.realtimeCheck, this.updatesCheck].filter(Boolean);
    }

    get problems() {
        return this.checks.filter((check) => check.status === 'critical' || check.status === 'warning');
    }

    get schedulerCheck() {
        const newest = newestStart(this.tasks);
        const status = heartbeatStatus(this.tasks, this.now);
        const age = formatAge(newest, this.now);
        return {
            key: 'scheduler',
            title: 'Scheduler',
            detail: newest ? `last run ${formatWhen(newest)} · ${age}` : 'no task has run yet',
            status,
            label: status === 'ok' ? 'OK' : status === 'unknown' ? 'Unknown' : 'Stale',
            tone: STATUS_TONES[status],
            action: { label: 'Open jobs', ...DESTINATIONS.jobs },
        };
    }

    get failedJobsCheck() {
        const metric = this.kpis['failed-jobs'];
        if (!metric) {
            return null;
        }
        const total = Number(metric.value ?? 0);
        const recent = Number(metric.sparkline?.data?.[1] ?? 0);
        return {
            key: 'failed_jobs',
            title: 'Failed jobs',
            detail: `${total.toLocaleString()} · ${recent.toLocaleString()} in 30 days`,
            status: total > 0 ? 'critical' : 'ok',
            label: total > 0 ? total.toLocaleString() : 'None',
            tone: total > 0 ? 'crit' : 'ok',
            action: total > 0 ? { label: 'Review', ...DESTINATIONS.failedJobs } : null,
        };
    }

    get queueCheck() {
        const driver = this.diagnostic('Queue');
        return {
            key: 'queue',
            title: 'Queue',
            detail: `${driver ?? 'not configured'} · worker heartbeat unknown`,
            status: driver ? 'unknown' : 'critical',
            label: driver ? 'Unknown' : 'Missing',
            tone: driver ? 'warn' : 'crit',
            pending: true,
            action: { label: 'Set up', ...DESTINATIONS.infrastructure },
        };
    }

    get backupsCheck() {
        const settings = this.backups?.settings;
        if (!settings) {
            return null;
        }
        const completed = this.runs.filter((run) => run.status === 'completed');
        const newestDay = completed[0] ? formatDay(completed[0].completed_at ?? completed[0].started_at) : null;
        // The main database's run of that day, else the newest.
        const sameDay = completed.filter((run) => formatDay(run.completed_at ?? run.started_at) === newestDay);
        const shown = sameDay.find((run) => run.connection === 'mysql') ?? sameDay[0] ?? this.backups.last_success;
        const lastGood = shown?.completed_at ?? this.backups.last_success?.completed_at;
        const age = ageMs(lastGood, this.now);
        const interval = BACKUP_INTERVALS[settings.frequency] ?? BACKUP_INTERVALS.daily;
        // A run plus two hours of slack is on time; three missed runs is critical.
        let status = 'ok';
        if (!settings.enabled) {
            status = 'warning';
        } else if (age === null || age > interval * 3) {
            status = age === null ? 'critical' : age > interval * 14 ? 'critical' : 'warning';
        } else if (age > interval + 2 * 60 * 60 * 1000) {
            status = 'warning';
        }
        const detail = !settings.enabled
            ? 'scheduled backups are off'
            : shown
              ? `last good ${formatDay(lastGood)} · ${shown.connection ?? shown.database} ${formatBytes(shown.size_bytes)}`
              : 'no backup has succeeded yet';
        return {
            key: 'backups',
            title: 'Backups',
            detail,
            status,
            label: status === 'ok' ? 'OK' : !settings.enabled ? 'Off' : (formatAge(lastGood, this.now) ?? 'Never'),
            tone: STATUS_TONES[status],
            action: { label: 'Run now', run: 'backup' },
        };
    }

    get mailCheck() {
        const driver = this.diagnostic('Mail');
        return this.configCheck('mail', 'Mail', driver ? (MAIL_DRIVERS[driver] ?? driver) : null, { label: 'Send test', ...DESTINATIONS.messaging });
    }

    get storageCheck() {
        return this.configCheck('storage', 'Storage', this.diagnostic('Filesystem'), null);
    }

    get realtimeCheck() {
        return this.configCheck('realtime', 'Realtime', this.diagnostic('Socket'), null);
    }

    get updatesCheck() {
        const status = this.updates;
        if (!status) {
            return null;
        }
        if (status.checked === false) {
            return {
                key: 'updates',
                title: 'Updates',
                detail: `${status.current ?? '—'} · not checked`,
                status: 'unknown',
                label: 'Not checked',
                tone: 'neutral',
                action: { label: 'Check', ...DESTINATIONS.updates },
            };
        }
        const security = status.security || status.level === 'critical';
        const available = status.update_available;
        return {
            key: 'updates',
            title: 'Updates',
            detail: available ? `${status.current} · ${status.latest} available` : `${status.current} · latest`,
            status: security ? 'critical' : status.unsupported ? 'warning' : 'ok',
            label: security ? 'Security fix' : available ? 'Update' : 'Current',
            tone: security ? 'crit' : status.unsupported ? 'warn' : available ? 'info' : 'ok',
            action: available ? { label: 'Open', ...DESTINATIONS.updates } : null,
        };
    }

    /** A check the console can only see configured today; PR C checks it live. */
    configCheck(key, title, value, action) {
        return {
            key,
            title,
            detail: value ? `${value} · configured` : 'not configured',
            status: value ? 'unknown' : 'critical',
            label: value ? 'Configured' : 'Missing',
            tone: value ? 'neutral' : 'crit',
            pending: Boolean(value),
            action,
        };
    }

    diagnostic(title) {
        const item = this.diagnostics.find((candidate) => candidate.title === title);
        return item && item.value !== 'Missing' ? item.description : null;
    }

    /** What needs attention: failing checks, organizations to review, configuration gaps, stale purges. */
    get attention() {
        const items = [];
        const scheduler = this.checks.find((check) => check.key === 'scheduler');
        if (scheduler && (scheduler.status === 'critical' || scheduler.status === 'warning')) {
            const newest = newestStart(this.tasks);
            items.push({
                id: 'scheduler',
                text: newest ? `Scheduler has not run for ${formatAge(newest, this.now)}` : 'The scheduler has never run',
                action: { label: 'Open', ...DESTINATIONS.jobs },
            });
        }
        const backups = this.checks.find((check) => check.key === 'backups');
        if (backups && backups.status !== 'ok' && backups.status !== 'unknown') {
            items.push({
                id: 'backups',
                text: backups.label === 'Off' ? 'Scheduled backups are off' : `No successful backup for ${backups.label}`,
                action: { label: 'Open', ...DESTINATIONS.backups },
            });
        }
        for (const check of this.checks) {
            if (['scheduler', 'backups', 'failed_jobs', 'queue'].includes(check.key) || !(check.status === 'critical' || check.status === 'warning')) {
                continue;
            }
            items.push({ id: check.key, text: `${check.title}: ${check.detail}`, action: check.action ? { ...check.action, label: check.action.label ?? 'Open' } : null });
        }
        for (const risk of this.risks) {
            const reason = { 'Incomplete onboarding': 'has not finished onboarding', 'Missing owner': 'has no owner', 'Status review': 'needs a status review' }[risk.value] ?? risk.value;
            items.push({ id: `org-${risk.description}`, text: `${risk.title} ${reason}`, action: { label: 'Open', route: risk.route, models: risk.routeModels } });
        }
        for (const gap of this.gaps) {
            items.push({ id: `gap-${gap.title}`, text: `${gap.title} is not configured`, action: { label: 'Fix', ...DESTINATIONS.infrastructure } });
        }
        const purges = this.tasks.filter((task) => String(task.name).startsWith('purge:') && taskState(task, this.now).id === 'stale');
        if (purges.length) {
            const newest = newestStart(purges);
            items.push({ id: 'purges', text: `Purge jobs last ran ${formatDay(newest)}: logs are not trimmed`, action: { label: 'Open', ...DESTINATIONS.jobs } });
        }
        return items;
    }

    /** The rail: Overview counts failing checks; Jobs and schedule shows "!" while the scheduler is stale. */
    updateBadges() {
        const problems = this.problems;
        const critical = problems.some((check) => check.status === 'critical');
        this.adminNavigation.setBadge('overview', problems.length ? { count: problems.length, tone: critical ? 'crit' : 'warn', title: `${problems.length} checks need attention` } : null);
        const scheduler = this.checks.find((check) => check.key === 'scheduler');
        const stale = scheduler && (scheduler.status === 'critical' || scheduler.status === 'warning');
        this.adminNavigation.setBadge('jobs-and-schedule', stale ? { count: '!', tone: 'crit', title: 'The scheduler is not running' } : null);
    }

    @task *load() {
        const quiet = (promise) => promise.catch(() => null);
        if (!this.adminCapabilities.loaded) {
            yield this.adminCapabilities.load();
        }
        const kpiKeys = ['organizations-total', 'users-total', 'active-admins', 'failed-jobs', 'suspicious-activity'];
        const [health, tasks, backups, runs, updates, diagnostics, risks, gaps, ...kpis] = yield Promise.all([
            this.isLive ? quiet(this.fetch.get('admin/health')) : null,
            quiet(this.fetch.get('schedule-monitor/tasks')),
            quiet(this.fetch.get('database-backups/settings')),
            quiet(this.fetch.get('database-backups/runs', { limit: 10 })),
            quiet(this.fetch.get('updates/status')),
            quiet(this.fetch.get('metrics/admin/widgets/system-diagnostics')),
            quiet(this.fetch.get('metrics/admin/widgets/organization-risk-queue')),
            quiet(this.fetch.get('metrics/admin/widgets/configuration-gaps')),
            ...kpiKeys.map((key) => quiet(this.fetch.get(`metrics/admin/kpis/${key}`))),
        ]);
        this.health = health;
        this.tasks = Array.isArray(tasks) ? tasks : (tasks?.tasks ?? []);
        this.backups = backups;
        this.runs = runs?.runs ?? [];
        this.updates = updates;
        this.diagnostics = diagnostics?.items ?? [];
        this.risks = risks?.items ?? [];
        this.gaps = gaps?.items ?? [];
        this.kpis = Object.fromEntries(kpiKeys.map((key, index) => [key, kpis[index]]).filter(([, value]) => value));
        this.now = Date.now();
        this.checkedAt = toDate(health?.checked_at) ?? new Date(this.now);
        this.updateBadges();
    }

    @task *runBackup() {
        try {
            yield this.fetch.post('database-backups/run', {});
            this.notifications.success('Backup queued. It runs in the background; Backups shows its progress.');
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @action go(destination) {
        if (!destination) {
            return;
        }
        if (destination.run === 'backup') {
            return this.runBackup.perform();
        }
        if (destination.url) {
            return window.open(destination.url, '_blank', 'noopener');
        }
        if (destination.panel) {
            const [group, view] = destination.panel;
            return this.router.transitionTo('console.admin.virtual', group, { queryParams: { view, ...(destination.query ?? {}) } });
        }
        if (destination.route) {
            const models = destination.models ?? [];
            return destination.query ? this.router.transitionTo(destination.route, ...models, { queryParams: destination.query }) : this.router.transitionTo(destination.route, ...models);
        }
    }

    @action rerun() {
        this.load.perform();
    }
}

const LIVE_LABELS = { ok: 'OK', warning: 'Warning', critical: 'Critical', unknown: 'Unknown' };

/** 5 => "5 min ago", 150 => "2 h ago", 22042 => "15 days ago". */
function minutesAgo(minutes) {
    if (minutes < 1) {
        return 'just now';
    }
    if (minutes < 60) {
        return `${Math.round(minutes)} min ago`;
    }
    if (minutes < 48 * 60) {
        return `${Math.round(minutes / 60)} h ago`;
    }
    return `${Math.round(minutes / 1440)} days ago`;
}

/** A live check's metric (`{ label, value, unit }`, or a plain value) as one short line: "Latency 12 ms". */
export function formatMetric(metric) {
    if (metric === null || metric === undefined || metric === '') {
        return null;
    }
    if (typeof metric !== 'object') {
        return String(metric);
    }
    if (metric.unit === 'minutes ago' && Number.isFinite(Number(metric.value))) {
        return [metric.label, minutesAgo(Number(metric.value))].filter(Boolean).join(' ');
    }
    const value = [metric.value, metric.unit].filter((part) => part !== null && part !== undefined && part !== '').join(' ');
    return [metric.label, value].filter(Boolean).join(' ') || null;
}
