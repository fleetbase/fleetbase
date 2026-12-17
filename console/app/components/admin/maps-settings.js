import ConfigureServicesComponent from '../configure/services';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';

/**
 * Platform › Maps and routing, core part (PS2): the Google Maps key and
 * locale, moved here from Services. Fleet-Ops, VROOM and Valhalla add their
 * sections to the page's slot below it.
 *
 * Keeps `Configure::Services`' endpoint and payload (this extends it), so
 * saving still sends every service value it loaded.
 */
export default class AdminMapsSettingsComponent extends ConfigureServicesComponent {
    @tracked saved = null;
    @tracked editingKey = false;

    constructor() {
        super(...arguments);
        this.loadConfigValues.last?.then(() => this.snapshot());
    }

    get maskedKey() {
        const key = this.googleMapsApiKey ?? '';
        return key ? `set · ••••${key.slice(-4)}` : 'Not set';
    }

    get changes() {
        if (!this.saved) {
            return [];
        }
        const changes = [];
        if ((this.googleMapsApiKey ?? '') !== this.saved.key) changes.push('Google Maps API key');
        if ((this.googleMapsLocale ?? '') !== this.saved.locale) changes.push('Map locale');
        return changes;
    }

    get summary() {
        return `${this.changes.length} unsaved · ${this.changes.join(', ')}`;
    }

    snapshot() {
        this.saved = { key: this.googleMapsApiKey ?? '', locale: this.googleMapsLocale ?? '' };
        this.editingKey = false;
    }

    @action set(key, event) {
        this[key] = event.target.value;
    }

    @action editKey() {
        this.editingKey = true;
    }

    @action discard() {
        this.googleMapsApiKey = this.saved.key;
        this.googleMapsLocale = this.saved.locale;
        this.editingKey = false;
    }

    /** `Configure::Services`' save, then the bar clears. */
    @task *saveAll() {
        try {
            yield this.fetch.post('settings/services-config', {
                aws: { key: this.awsKey, secret: this.awsSecret, region: this.awsRegion },
                ipinfo: { api_key: this.ipinfoApiKey },
                googleMaps: { api_key: this.googleMapsApiKey, locale: this.googleMapsLocale },
                twilio: { sid: this.twilioSid, token: this.twilioToken, from: this.twilioFrom },
                sms: this.smsConfigForSave,
                sentry: { dsn: this.sentryDsn },
            });
            this.snapshot();
            this.notifications.success('Map settings saved.');
        } catch (error) {
            this.notifications.serverError(error);
        }
    }
}
