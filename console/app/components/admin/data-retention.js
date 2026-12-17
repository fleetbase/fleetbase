import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';

/**
 * DR1: how long each kind of record is kept. Core logs first, then each
 * extension's rows under its name (`admin/retention`, core-api PR A).
 * Extensions with their own settings add sections to the page's slot below.
 */
export default class AdminDataRetentionComponent extends Component {
    @service fetch;
    @service notifications;
    @tracked rows = [];
    @tracked draft = {};
    @tracked failed = false;

    constructor() {
        super(...arguments);
        this.load.perform();
    }

    /** `[{ title, source, rows }]`: core first, then each extension. */
    get groups() {
        const groups = new Map();
        for (const row of this.rows) {
            const source = row.source ?? 'core';
            if (!groups.has(source)) {
                groups.set(source, {
                    source,
                    title: source === 'core' ? 'Core logs' : (row.group_title ?? row.source_title ?? source.charAt(0).toUpperCase() + source.slice(1)),
                    badge: source === 'core' ? null : (row.extension ?? 'Extension'),
                    isCore: source === 'core',
                    rows: [],
                });
            }
            groups.get(source).rows.push({ ...row, value: this.draft[row.key] ?? row.days, isEdited: row.key in this.draft });
        }
        return [...groups.values()].sort((a, b) => Number(b.isCore) - Number(a.isCore));
    }

    get edits() {
        return this.rows.filter((row) => row.key in this.draft).map((row) => `${row.title} ${row.days} → ${this.draft[row.key]} days`);
    }

    get summary() {
        const count = this.edits.length;
        return `${count} unsaved · ${this.edits.join(', ')}`;
    }

    @task *load() {
        try {
            const response = yield this.fetch.get('admin/retention');
            this.rows = response?.rows ?? [];
            this.draft = {};
            this.failed = false;
        } catch {
            this.failed = true;
        }
    }

    @task *save() {
        try {
            const response = yield this.fetch.put('admin/retention', { days: this.draft });
            this.rows = response?.rows ?? this.rows;
            this.draft = {};
            this.notifications.success('Retention saved.');
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @action set(row, event) {
        const days = parseInt(event.target.value, 10);
        const draft = { ...this.draft };
        if (Number.isNaN(days) || days === row.days) {
            delete draft[row.key];
        } else {
            draft[row.key] = Math.min(row.max ?? days, Math.max(row.min ?? 1, days));
        }
        this.draft = draft;
    }

    @action discard() {
        this.draft = {};
    }
}
