import ConfigureServicesComponent from '../configure/services';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';

/**
 * The services this page configures: each a row, and its fields in a sheet.
 * Fields are `[property, label, { secret, mono, placeholder, sub }]`; the
 * property is `Configure::Services`' own tracked value.
 */
const SERVICES = [
    {
        key: 'aws',
        name: 'AWS',
        icon: 'aws',
        prefix: 'fab',
        used: 'S3 storage, SES email and SNS text messages',
        fields: [
            ['awsKey', 'Access key ID', { mono: true, placeholder: 'AKIA…' }],
            ['awsSecret', 'Secret access key', { secret: true }],
            ['awsRegion', 'Region', { mono: true, placeholder: 'us-east-1', sub: 'Where SES and SNS calls go' }],
        ],
        required: ['awsKey', 'awsSecret'],
    },
    {
        key: 'sentry',
        name: 'Sentry',
        icon: 'bug',
        used: 'Error reporting for the API and console',
        fields: [['sentryDsn', 'DSN', { secret: true, placeholder: 'https://…@o0.ingest.sentry.io/0' }]],
        required: ['sentryDsn'],
        testable: true,
    },
    {
        key: 'ipinfo',
        name: 'IPInfo',
        icon: 'location-crosshairs',
        used: 'Locates sign-ins and API requests by IP address',
        fields: [['ipinfoApiKey', 'API key', { secret: true }]],
        required: ['ipinfoApiKey'],
    },
];

const PROPERTIES = SERVICES.flatMap((service) => service.fields.map(([property]) => property));

/** "AKIAIOSFODNN7EXAMPLE" → "AKIA••••MPLE"; short values are only dots. */
function mask(value) {
    const text = String(value ?? '');
    return text.length > 12 ? `${text.slice(0, 4)}••••${text.slice(-4)}` : '••••••••';
}

/**
 * Platform › Services: AWS, Sentry and IPInfo as rows with a Configured or
 * Not set pill; Edit opens the service's fields in a sheet, and the edits wait
 * in a save bar (⌘S). Google Maps and the SMS providers moved to Maps and
 * routing and Messaging; extensions add their services from the page's slot.
 *
 * Keeps `Configure::Services`' endpoint and payload (this extends it), so
 * saving still sends every service value it loaded.
 */
export default class AdminServicesSettingsComponent extends ConfigureServicesComponent {
    @tracked saved = null;
    @tracked editing = null;
    @tracked testing = null;
    @tracked testTook = null;

    constructor() {
        super(...arguments);
        this.loadConfigValues.last?.then(() => this.snapshot());
        document.addEventListener('keydown', this.saveShortcut);
    }

    willDestroy() {
        super.willDestroy(...arguments);
        document.removeEventListener('keydown', this.saveShortcut);
    }

    /** ⌘S / Ctrl+S saves what the bar lists. */
    saveShortcut = (event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === 's' && this.changes.length && !this.saveAll.isRunning) {
            event.preventDefault();
            this.saveAll.perform();
        }
    };

    isConfigured(service) {
        return service.required.every((property) => Boolean(this[property]));
    }

    get rows() {
        return SERVICES.map((service) => {
            const configured = this.isConfigured(service);
            const parts = [service.used];
            if (service.key === 'aws' && configured) {
                parts.push(this.awsRegion || 'us-east-1', mask(this.awsKey));
            }
            return { ...service, configured, sub: parts.join(' · ') };
        });
    }

    get editingRow() {
        return this.rows.find((row) => row.key === this.editing) ?? null;
    }

    get editingFields() {
        return (this.editingRow?.fields ?? []).map(([property, label, options = {}]) => ({ property, label, value: this[property], ...options }));
    }

    get changes() {
        if (!this.saved) {
            return [];
        }
        return SERVICES.filter((service) => service.fields.some(([property]) => (this[property] ?? '') !== this.saved[property])).map((service) => service.name);
    }

    get summary() {
        return `${this.changes.length} unsaved · ${this.changes.join(', ')}`;
    }

    get testSucceeded() {
        return this.sentryTestResponse && this.sentryTestResponse.status !== 'error';
    }

    snapshot() {
        this.saved = Object.fromEntries(PROPERTIES.map((property) => [property, this[property] ?? '']));
    }

    @action edit(key) {
        this.editing = key;
        this.testing = null;
    }

    @action closeEditor() {
        this.editing = null;
    }

    @action set(property, event) {
        this[property] = event.target.value;
    }

    @action toggleTest(key) {
        this.testing = this.testing === key ? null : key;
        this.sentryTestResponse = null;
    }

    @task *sendTest() {
        const started = performance.now();
        yield this.testSentry.perform();
        this.testTook = ((performance.now() - started) / 1000).toFixed(1);
    }

    @action discard() {
        for (const property of PROPERTIES) {
            this[property] = this.saved[property];
        }
        this.editing = null;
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
            this.editing = null;
            this.notifications.success('Services saved.');
        } catch (error) {
            this.notifications.serverError(error);
        }
    }
}
