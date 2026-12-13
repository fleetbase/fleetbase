import Component from '@glimmer/component';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import { inject as service } from '@ember/service';
import { tracked } from '@glimmer/tracking';

const TONES = {
    info: { icon: 'circle-info', block: 'bg-blue-100 border-blue-600 dark:border-blue-500', text: 'dark:text-blue-900' },
    warning: { icon: 'triangle-exclamation', block: 'bg-yellow-100 border-yellow-600 dark:border-yellow-500', text: 'dark:text-yellow-900' },
    critical: { icon: 'shield-halved', block: 'bg-red-100 border-red-600 dark:border-red-500', text: 'dark:text-red-900' },
};

const dismissKey = (status) => `fleetbase:update-notice:dismissed:${status.latest}`;

/**
 * Tells a system administrator that this install is behind the latest Fleetbase
 * release. It only informs; nothing is blocked.
 *
 * The API decides the level:
 * - `info`: a newer release exists. Can be dismissed, and stays dismissed until the next release.
 * - `warning`: the running version is no longer supported. Cannot be dismissed.
 * - `critical`: the running version is missing a security fix. Cannot be dismissed.
 *
 * Renders nothing for anyone who is not an administrator, when the install is
 * up to date, and when the check could not run.
 */
export default class UpdateNoticeComponent extends Component {
    @service fetch;
    @service currentUser;

    @tracked status = null;
    // Set from storage when the status loads, so it takes no initial value.
    @tracked dismissed;

    constructor() {
        super(...arguments);
        this.load.perform();
    }

    get tone() {
        return TONES[this.status?.level];
    }

    get isCritical() {
        return this.status.level === 'critical';
    }

    get isWarning() {
        return this.status.level === 'warning';
    }

    get dismissible() {
        return this.status.level === 'info';
    }

    get shouldRender() {
        return Boolean(this.tone) && !(this.dismissible && this.dismissed);
    }

    @action dismiss() {
        window.localStorage.setItem(dismissKey(this.status), '1');
        this.dismissed = true;
    }

    @task *load() {
        if (!this.currentUser.isAdmin) {
            return;
        }

        // A check that fails says nothing: the administrator is not shown an error for a notice they never asked for.
        const status = yield this.fetch.get('updates/status').catch(() => null);

        if (status) {
            this.dismissed = window.localStorage.getItem(dismissKey(status)) === '1';
            this.status = status;
        }
    }
}
