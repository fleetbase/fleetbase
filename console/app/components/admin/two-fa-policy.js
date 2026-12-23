import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';
import getTwoFaMethods from '@fleetbase/console/utils/get-two-fa-methods';

/**
 * `Admin::TwoFaPolicy` — the system two-factor policy (`two-fa/config`): on or
 * off, the methods users choose from, and whether it is enforced.
 */
export default class AdminTwoFaPolicyComponent extends Component {
    @service fetch;
    @service notifications;
    @tracked twoFaSettings = {};
    methods = getTwoFaMethods();

    constructor() {
        super(...arguments);
        this.load.perform();
    }

    @action onTwoFaToggled(enabled) {
        this.twoFaSettings = { ...this.twoFaSettings, enabled };
    }

    @action onTwoFaMethodSelected(method) {
        this.twoFaSettings = { ...this.twoFaSettings, method };
    }

    @action onTwoFaEnforceToggled(enforced) {
        this.twoFaSettings = { ...this.twoFaSettings, enforced };
    }

    @task *load() {
        try {
            const settings = yield this.fetch.get('two-fa/config');
            if (settings) {
                this.twoFaSettings = settings;
            }
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @task *save() {
        try {
            yield this.fetch.post('two-fa/config', { twoFaSettings: this.twoFaSettings });
            this.notifications.success('Two-factor policy saved.');
        } catch (error) {
            this.notifications.serverError(error);
        }
    }
}
