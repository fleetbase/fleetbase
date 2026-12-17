import ConfigureMailComponent from '../configure/mail';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';

const MAILERS = {
    smtp: 'SMTP',
    ses: 'Amazon SES',
    mailgun: 'Mailgun',
    postmark: 'Postmark',
    sendgrid: 'SendGrid',
    resend: 'Resend',
    'microsoft-graph': 'Microsoft 365 (Graph)',
    sendmail: 'Sendmail',
    log: 'Log only (nothing is sent)',
    array: 'Array (tests)',
    failover: 'Failover',
};

/** Each mailer's own fields: `[key, label, { secret, type }]`. */
const MAILER_FIELDS = {
    smtp: [
        ['smtpHost', 'Host'],
        ['smtpPort', 'Port', { type: 'number' }],
        ['smtpUsername', 'Username'],
        ['smtpPassword', 'Password', { secret: true }],
        ['smtpTimeout', 'Timeout', { type: 'number', sub: 'Seconds' }],
        ['smtpAuth_mode', 'Auth mode'],
    ],
    mailgun: [
        ['mailgunDomain', 'Domain'],
        ['mailgunEndpoint', 'Endpoint'],
        ['mailgunSecret', 'Secret', { secret: true }],
    ],
    postmark: [['postmarkToken', 'Server token', { secret: true }]],
    sendgrid: [['sendgridApi_key', 'API key', { secret: true }]],
    resend: [['resendKey', 'API key', { secret: true }]],
    'microsoft-graph': [
        ['microsoftGraphClient_id', 'Client ID'],
        ['microsoftGraphClient_secret', 'Client secret', { secret: true }],
        ['microsoftGraphTenant_id', 'Tenant ID'],
    ],
};

const LABELS = {
    mailer: 'Mailer',
    fromName: 'From name',
    fromAddress: 'From address',
    smtpEncryption: 'Encryption',
    microsoftGraphSave_to_sent_items: 'Save to sent items',
};

/**
 * Platform › Messaging › Email (PS1): delivery, sender and branding cards, a
 * test sent from a popover through the settings as they stand (saved or not),
 * and a save bar that names what changed.
 *
 * Keeps `Configure::Mail`'s endpoints and payload (this extends it). The test
 * goes to the signed-in admin: `settings/test-mail-config` takes no recipient.
 */
export default class AdminMailSettingsComponent extends ConfigureMailComponent {
    @service currentUser;

    @tracked saved = null;
    @tracked testing = false;
    @tracked testTook = null;
    @tracked aws = null;

    constructor() {
        super(...arguments);
        this.loadConfigValues.last?.then(() => this.snapshot());
        this.fetch
            .get('settings/services-config')
            .then((config) => {
                this.aws = { region: config?.awsRegion, configured: Boolean(config?.awsKey) };
            })
            .catch(() => null);
    }

    get keys() {
        return ['mailer', 'fromName', 'fromAddress', 'smtpEncryption', 'microsoftGraphSave_to_sent_items', ...Object.values(MAILER_FIELDS).flatMap((fields) => fields.map(([key]) => key))];
    }

    get mailerOptions() {
        return (this.mailers.length ? this.mailers : Object.keys(MAILERS)).map((key) => ({ key, label: MAILERS[key] ?? key }));
    }

    get mailerName() {
        return MAILERS[this.mailer] ?? this.mailer;
    }

    get fields() {
        return (MAILER_FIELDS[this.mailer] ?? []).map(([key, label, options = {}]) => ({ key, label, value: this[key], ...options }));
    }

    get isSes() {
        return this.mailer === 'ses';
    }

    get changes() {
        if (!this.saved) {
            return [];
        }
        const labels = Object.fromEntries(Object.values(MAILER_FIELDS).flatMap((fields) => fields.map(([key, label]) => [key, label])));
        return this.keys.filter((key) => JSON.stringify(this[key] ?? null) !== JSON.stringify(this.saved[key] ?? null)).map((key) => LABELS[key] ?? labels[key] ?? key);
    }

    get summary() {
        return `${this.changes.length} unsaved · ${[...new Set(this.changes)].join(', ')}`;
    }

    get testSucceeded() {
        return this.testResponse && this.testResponse.status !== 'error';
    }

    snapshot() {
        this.saved = Object.fromEntries(this.keys.map((key) => [key, this[key] ?? null]));
    }

    @action set(key, event) {
        this[key] = event?.target ? event.target.value : event;
    }

    @action selectMailer(event) {
        this.setMailer(event.target.value);
    }

    @action toggleTest() {
        this.testing = !this.testing;
        this.testResponse = null;
        this.testTook = null;
    }

    @action discard() {
        for (const key of this.keys) {
            this[key] = this.saved[key];
        }
    }

    @task *sendTest() {
        const started = performance.now();
        yield this.test.perform();
        this.testTook = ((performance.now() - started) / 1000).toFixed(1);
    }

    /** `Configure::Mail`'s save, then the bar clears. */
    @task *saveAll() {
        try {
            yield this.fetch.post('settings/mail-config', {
                mailer: this.mailer,
                from: { address: this.fromAddress, name: this.fromName },
                smtp: this.serializeSmtpConfig(),
                mailgun: this.serializeMailgunConfig(),
                postmark: this.serializePostmarkConfig(),
                sendgrid: this.serializeSendgridConfig(),
                resend: this.serializeResendConfig(),
                microsoftGraph: this.serializeMicrosoftGraphConfig(),
            });
            this.snapshot();
            this.notifications.success('Mail configuration saved.');
        } catch (error) {
            this.notifications.serverError(error);
        }
    }
}
