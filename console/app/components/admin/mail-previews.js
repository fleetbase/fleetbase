import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';

const WIDTHS = [
    { id: 'desktop', label: 'Desktop' },
    { id: 'phone', label: 'Phone' },
];

/**
 * Platform › Messaging › Previews: every email the installed extensions can
 * send, and what each looks like. The server renders the real template from
 * made-up data (`admin/mail-previews/:id`); nothing is sent or saved. An email
 * whose extension registered no sample is listed and says so.
 */
export default class AdminMailPreviewsComponent extends Component {
    @service fetch;
    @service adminCapabilities;

    widths = WIDTHS;

    @tracked emails = [];
    @tracked query = '';
    @tracked selected = null;
    @tracked preview = null;
    @tracked width = 'desktop';
    @tracked listFailed = false;
    @tracked error = null;

    constructor() {
        super(...arguments);
        this.load.perform();
    }

    get isLive() {
        return this.adminCapabilities.has('mail_previews');
    }

    get matches() {
        const words = this.query.toLowerCase().split(/\s+/).filter(Boolean);
        return this.emails.filter((email) => {
            const text = [email.name, email.package, email.group, email.sent, email.to, email.class].filter(Boolean).join(' ').toLowerCase();
            return words.every((word) => text.includes(word));
        });
    }

    /** `[{ name, groups: [{ name, emails }] }]`, in the order the server lists them. */
    get packages() {
        const packages = new Map();
        for (const email of this.matches) {
            const groups = packages.get(email.package) ?? packages.set(email.package, new Map()).get(email.package);
            const emails = groups.get(email.group) ?? groups.set(email.group, []).get(email.group);
            emails.push(email);
        }
        return [...packages].map(([name, groups]) => ({ name, groups: [...groups].map(([group, emails]) => ({ name: group, emails })) }));
    }

    @action search(event) {
        this.query = event.target.value;
    }

    @action setWidth(width) {
        this.width = width;
    }

    // Opened by its address, the tab is here before the server has said what it can do.
    @task *load() {
        if (!this.adminCapabilities.loaded) {
            yield this.adminCapabilities.load();
        }
        if (!this.isLive) {
            return;
        }
        this.listFailed = false;
        try {
            const { emails } = yield this.fetch.get('admin/mail-previews');
            this.emails = emails ?? [];
        } catch {
            this.listFailed = true;
            return;
        }
        const first = this.emails.find((email) => email.previewable);
        if (first) {
            yield this.open.perform(first);
        }
    }

    // Restartable, so a slow render never replaces the email picked after it.
    @task({ restartable: true }) *open(email) {
        this.selected = email;
        this.preview = null;
        this.error = null;
        if (!email.previewable) {
            return;
        }
        try {
            const response = yield this.fetch.get(`admin/mail-previews/${email.id}`);
            this.preview = response.email;
        } catch (error) {
            this.error = error?.message ?? 'This email could not be rendered.';
        }
    }
}
