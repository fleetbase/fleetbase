import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';

const LEVELS = {
    none: { tone: 'success', label: 'Up to date' },
    info: { tone: 'info', label: 'Update available' },
    warning: { tone: 'warning', label: 'No longer supported' },
    critical: { tone: 'danger', label: 'Security fix available' },
};

/** Maintenance › Updates: the running version against the latest release (`updates/status`, `updates/check`). */
export default class AdminPagesUpdatesComponent extends Component {
    @service fetch;
    @service notifications;
    @tracked status = null;

    constructor() {
        super(...arguments);
        this.load.perform();
    }

    get level() {
        if (this.status && this.status.checked === false) {
            return { tone: 'default', label: 'Not checked' };
        }
        return LEVELS[this.status?.level] ?? LEVELS.none;
    }

    get tone() {
        return this.level.tone;
    }

    get label() {
        return this.level.label;
    }

    @task *load() {
        this.status = yield this.fetch.get('updates/status').catch(() => null);
    }

    @task *check() {
        try {
            this.status = yield this.fetch.post('updates/check');
        } catch (error) {
            this.notifications.serverError(error);
        }
    }
}
