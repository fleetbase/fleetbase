import ConfigureOauthAppsComponent from '../../configure/oauth-apps';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';
import { format as formatDate } from 'date-fns';

const FIELDS = ['name', 'description', 'redirect_uris', 'allowed_scopes', 'logo_url', 'website_url', 'privacy_url', 'terms_url', 'official', 'development', 'confidential'];

function day(value, pattern = 'd MMM') {
    return value ? formatDate(new Date(value), pattern) : '—';
}

function host(uri) {
    try {
        return new URL(uri).host;
    } catch {
        return uri ?? '—';
    }
}

/**
 * Security › API access. SA2: the platform token and the apps that sign in
 * with Fleetbase, each a card. SA3 (`tab=apps`): those apps as a table with a
 * sheet: credentials, redirect URIs, scopes, who authorized it, and its log.
 *
 * Apps keep `Configure::OauthApps`' endpoints and rules (this extends it):
 * a secret is shown once, after registering or rotating.
 */
export default class AdminPagesApiAccessComponent extends ConfigureOauthAppsComponent {
    @service adminCapabilities;
    @service adminNavigation;

    @tracked selectedId = null;
    @tracked creating = false;
    @tracked view = 'all';
    @tracked sheetTab = 'settings';
    @tracked editingScopes = false;
    @tracked editingDetails = false;
    @tracked newUri = '';
    @tracked addingUri = false;
    @tracked savedForm = null;
    @tracked activity = [];

    willDestroy() {
        super.willDestroy(...arguments);
        this.adminNavigation.setTrail([]);
    }

    get isAppsView() {
        return this.args.controller?.tab === 'apps';
    }

    get title() {
        return this.isAppsView ? 'Apps that sign in with Fleetbase' : 'API access';
    }

    get description() {
        return this.isAppsView ? '“Continue with Fleetbase” for other products' : 'The platform token and apps that sign in with Fleetbase';
    }

    get rows() {
        return this.apps.map((app) => ({
            app,
            id: app.id,
            name: app.name,
            isActive: !app.disabled_at,
            created: day(app.created_at),
            createdLong: day(app.created_at, 'd MMM yyyy'),
            redirectHost: host(app.redirect_uris?.[0]),
            clientId: `${String(app.id).slice(0, 10)}…`,
        }));
    }

    get views() {
        const active = this.rows.filter((row) => row.isActive).length;
        return [
            { id: 'all', label: 'All', count: this.rows.length },
            { id: 'active', label: 'Active', count: active },
            { id: 'disabled', label: 'Disabled', count: this.rows.length - active },
        ];
    }

    get visibleRows() {
        if (this.view === 'active') {
            return this.rows.filter((row) => row.isActive);
        }
        if (this.view === 'disabled') {
            return this.rows.filter((row) => !row.isActive);
        }
        return this.rows;
    }

    get selected() {
        return this.rows.find((row) => row.id === this.selectedId) ?? null;
    }

    get uris() {
        return String(this.form?.redirect_uris ?? '')
            .split(/\s+/)
            .map((uri) => uri.trim())
            .filter(Boolean);
    }

    get scopeLabel() {
        const scopes = this.form?.allowed_scopes ?? [];
        return scopes.length ? scopes.join(', ') : 'None';
    }

    get isDirty() {
        return Boolean(this.form && this.savedForm && JSON.stringify(this.pick(this.form)) !== JSON.stringify(this.savedForm));
    }

    get hasActivity() {
        return this.adminCapabilities.has('audit_log');
    }

    pick(form) {
        return Object.fromEntries(FIELDS.map((key) => [key, form[key]]));
    }

    @action setView(view) {
        this.view = view;
    }

    @action open(row) {
        this.args.controller?.setTab?.('apps');
        this.select(row);
    }

    @action select(row) {
        this.creating = false;
        this.selectedId = row.id;
        this.sheetTab = 'settings';
        this.editingScopes = false;
        this.editingDetails = false;
        this.newUri = '';
        this.addingUri = false;
        if (this.revealedSecret?.app?.id !== row.id) {
            this.revealedSecret = null;
        }
        this.startEdit(row.app);
        this.savedForm = this.pick(this.form);
        this.adminNavigation.setTrail([{ label: row.name }]);
    }

    @action startNew() {
        this.args.controller?.setTab?.('apps');
        this.selectedId = null;
        this.revealedSecret = null;
        this.startCreate();
        this.savedForm = null;
        this.creating = true;
        this.adminNavigation.setTrail([{ label: 'New app' }]);
    }

    @action closeSheet() {
        this.selectedId = null;
        this.creating = false;
        this.cancelForm();
        this.savedForm = null;
        this.adminNavigation.setTrail([]);
    }

    @action revert() {
        const row = this.selected;
        if (row) {
            this.select(row);
        }
    }

    @action setSheetTab(tab) {
        this.sheetTab = tab;
        if (tab === 'grants' && this.selected && this.grantsFor?.id !== this.selected.id) {
            this.showGrants.perform(this.selected.app);
        }
        if (tab === 'activity' && this.hasActivity) {
            this.loadActivity.perform();
        }
    }

    @action removeUri(uri) {
        this.form = { ...this.form, redirect_uris: this.uris.filter((item) => item !== uri).join('\n') };
    }

    @action setNewUri(event) {
        this.newUri = event.target.value;
    }

    @action addUri(event) {
        event?.preventDefault?.();
        const uri = this.newUri.trim();
        if (!uri || this.uris.includes(uri)) {
            return;
        }
        this.form = { ...this.form, redirect_uris: [...this.uris, uri].join('\n') };
        this.newUri = '';
    }

    @action toggleAddingUri() {
        this.addingUri = !this.addingUri;
    }

    @action toggleEditingScopes() {
        this.editingScopes = !this.editingScopes;
    }

    @action toggleEditingDetails() {
        this.editingDetails = !this.editingDetails;
    }

    @action copy(value) {
        navigator.clipboard?.writeText(value ?? '');
        this.notifications.success('Copied.');
    }

    /** Register or update the open app, then keep it open (a new one with its secret shown once). */
    @task *saveApp() {
        try {
            if (this.creating) {
                const payload = yield this.fetch.post('oauth-server/apps', this.serialize());
                this.notifications.success('App registered.');
                yield this.load.perform();
                const row = this.rows.find((item) => item.id === payload.app?.id);
                if (row) {
                    this.select(row);
                }
                this.revealedSecret = { app: payload.app, secret: payload.client_secret };
            } else {
                yield this.fetch.put(`oauth-server/apps/${this.selectedId}`, this.serialize());
                this.notifications.success('App updated.');
                yield this.load.perform();
                if (this.selected) {
                    this.select(this.selected);
                }
            }
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @task *loadActivity() {
        try {
            const response = yield this.fetch.get('admin/audit-logs', { subject: this.selectedId, limit: 20 });
            this.activity = (response?.audit_logs ?? []).map((entry) => ({ ...entry, when: day(entry.created_at, 'd MMM HH:mm') }));
        } catch {
            this.activity = [];
        }
    }
}
