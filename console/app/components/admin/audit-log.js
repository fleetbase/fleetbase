import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task, timeout } from 'ember-concurrency';

/** The groups an entry is filed under (MA3), as views over the log. */
export const VIEWS = [
    { id: 'all', label: 'All', group: null },
    { id: 'settings', label: 'Settings', group: 'platform' },
    { id: 'people', label: 'People', group: 'people' },
    { id: 'security', label: 'Security', group: 'security' },
    { id: 'extensions', label: 'Extensions', group: 'extensions' },
];

const GROUP_LABELS = {
    people: 'People',
    security: 'Security',
    platform: 'Platform',
    billing: 'Billing',
    extensions: 'Extensions',
    maintenance: 'Maintenance',
};

const SECRET = '••••••';

function show(value) {
    if (value === null || value === undefined || value === '') {
        return '—';
    }
    if (typeof value === 'object') {
        return JSON.stringify(value);
    }
    return String(value);
}

/** Flattens `{ mail: { mailer: 'ses' } }` into `{ 'mail.mailer': 'ses' }`, so a change reads field by field. */
export function flatten(value, prefix = '', into = {}) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        for (const [key, child] of Object.entries(value)) {
            flatten(child, prefix ? `${prefix}.${key}` : key, into);
        }
    } else if (prefix) {
        into[prefix] = value;
    }
    return into;
}

/** The fields an entry changed: `[{ field, before, after }]`, unchanged fields left out. */
export function changesOf(entry) {
    const before = flatten(entry?.before ?? {});
    const after = flatten(entry?.after ?? {});
    const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])];
    return fields
        .filter((field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]) || before[field] === SECRET)
        .map((field) => ({ field, before: show(before[field]), after: show(after[field]) }));
}

/** One line for the Change column: "ses → smtp", "mailer, from name", or the reason. */
export function changeSummary(entry) {
    const changes = changesOf(entry);
    if (changes.length === 1) {
        const [{ before, after }] = changes;
        return before === '—' ? `→ ${after}` : `${before} → ${after}`;
    }
    if (changes.length > 1) {
        return changes.map(({ field }) => field.split('.').pop().replace(/_/g, ' ')).join(', ');
    }
    return entry?.reason ? `reason: ${entry.reason}` : '—';
}

/** "settings.mail.updated" → "Mail settings saved", "organization.suspended" → "Organization suspended". */
export function actionLabel(entry) {
    if (entry?.title) {
        return entry.title;
    }
    const parts = String(entry?.action ?? '')
        .split('.')
        .filter(Boolean)
        .map((part) => part.replace(/[_-]/g, ' '));
    if (parts[0] === 'settings' && parts.length > 2) {
        const verb = parts[parts.length - 1] === 'updated' ? 'saved' : parts[parts.length - 1];
        parts.splice(0, parts.length, ...parts.slice(1, -1), 'settings', verb);
    }
    const label = parts.join(' ');
    return label ? label.charAt(0).toUpperCase() + label.slice(1) : '—';
}

/** Where the change happened: the organization or user it touched, else the admin page. */
export function whereOf(entry) {
    if (entry?.where) {
        return entry.where;
    }
    if (entry?.subject_name && entry.subject_type !== 'setting') {
        return entry.subject_name;
    }
    const group = GROUP_LABELS[entry?.group];
    return [group, entry?.subject_name].filter(Boolean).join(' › ') || '—';
}

/**
 * MA3: every admin action, who made it, where, and the change; a sheet shows the fields before and after.
 * Reads `admin/audit-logs` (core-api PR A).
 */
export default class AdminAuditLogComponent extends Component {
    @service fetch;
    @service notifications;
    @tracked view = 'all';
    @tracked query = '';
    @tracked entries = [];
    @tracked meta = null;
    @tracked page = 1;
    @tracked selected = null;
    @tracked failed = false;

    views = VIEWS;

    constructor() {
        super(...arguments);
        this.load.perform();
    }

    get params() {
        const group = VIEWS.find(({ id }) => id === this.view)?.group;
        const params = { page: this.page, limit: 50 };
        if (group) params.group = group;
        if (this.query) params.query = this.query;
        return params;
    }

    get rows() {
        return this.entries.map((entry) => ({
            entry,
            id: entry.id ?? entry.public_id ?? entry.uuid,
            when: entry.created_at,
            who: entry.admin?.name ?? entry.admin_name ?? '—',
            action: actionLabel(entry),
            where: whereOf(entry),
            change: changeSummary(entry),
        }));
    }

    get changes() {
        return changesOf(this.selected);
    }

    get hasMore() {
        return this.meta && this.meta.current_page < this.meta.last_page;
    }

    @task({ restartable: true }) *load() {
        try {
            const response = yield this.fetch.get('admin/audit-logs', this.params);
            const entries = response?.audit_logs ?? [];
            this.entries = this.page > 1 ? [...this.entries, ...entries] : entries;
            this.meta = response?.meta ?? null;
            this.failed = false;
        } catch {
            this.failed = true;
        }
    }

    @task({ restartable: true }) *search(event) {
        this.query = event.target.value;
        yield timeout(250);
        this.page = 1;
        yield this.load.perform();
    }

    @task *export() {
        try {
            yield this.fetch.download('admin/audit-logs/export', this.params, { fileName: 'admin-audit-log.csv' });
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @action setView(view) {
        this.view = view;
        this.page = 1;
        this.load.perform();
    }

    @action more() {
        this.page += 1;
        this.load.perform();
    }

    @action open(row) {
        this.selected = row.entry;
    }

    @action close() {
        this.selected = null;
    }
}
