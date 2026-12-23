import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import { actionLabel, changesOf } from '../../audit-log';

/**
 * OS5: what admins did to the organization (the Audit log filtered to it, core-api
 * PR A) beside what the organization did (extensions add their streams through
 * console:admin:organization:activity). An admin row opens its audit entry.
 */
export default class AdminOrganizationsSheetActivityComponent extends Component {
    @service fetch;
    @service adminCapabilities;
    @service router;
    @tracked entries = [];
    @tracked selected = null;

    constructor() {
        super(...arguments);
        if (this.hasAudit) {
            this.load.perform();
        }
    }

    get hasAudit() {
        return this.adminCapabilities.has('audit_log');
    }

    get rows() {
        return this.entries.map((entry) => ({
            entry,
            id: entry.id,
            when: entry.created_at,
            who: entry.admin?.name ?? entry.admin_name,
            action: actionLabel(entry),
            reason: entry.reason ?? '—',
        }));
    }

    get selectedChanges() {
        return changesOf(this.selected);
    }

    @task *load() {
        try {
            const response = yield this.fetch.get('admin/audit-logs', { company: this.args.organization.uuid, limit: 25 });
            this.entries = response?.audit_logs ?? [];
        } catch {
            this.entries = [];
        }
    }

    @action open(row) {
        this.selected = row.entry;
    }

    @action close() {
        this.selected = null;
    }

    @action openAuditLog() {
        this.router.transitionTo('console.admin.virtual', 'maintenance', { queryParams: { view: 'audit-log' } });
    }
}
