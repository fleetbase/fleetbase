import ConfigureServicesComponent from '../configure/services';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';

/** Each provider's fields: `[key, label, { secret, number }]`. */
const PROVIDER_FIELDS = {
    twilio: [
        ['sid', 'Account SID'],
        ['token', 'Auth token', { secret: true }],
        ['from', 'From number'],
    ],
    callpro: [
        ['api_key', 'API key', { secret: true }],
        ['from', 'From'],
        ['base_url', 'Base URL'],
    ],
    vonage: [
        ['api_key', 'API key'],
        ['api_secret', 'API secret', { secret: true }],
        ['from', 'From'],
    ],
    messagebird: [
        ['access_key', 'Access key', { secret: true }],
        ['originator', 'Originator'],
    ],
    aws_sns: [
        ['key', 'AWS access key'],
        ['secret', 'AWS secret', { secret: true }],
        ['region', 'Region'],
        ['sender_id', 'Sender ID'],
        ['sms_type', 'SMS type'],
    ],
    smpp: [
        ['host', 'Host'],
        ['port', 'Port', { number: true }],
        ['system_id', 'System ID'],
        ['password', 'Password', { secret: true }],
        ['source_addr', 'Source address'],
        ['bind_type', 'Bind type'],
    ],
    custom_http: [
        ['url', 'Gateway URL'],
        ['from', 'From'],
        ['auth_header', 'Auth header'],
        ['auth_token', 'Auth token', { secret: true }],
    ],
};

const SMPP_ADVANCED = [
    ['addr_ton', 'Bind TON'],
    ['addr_npi', 'Bind NPI'],
    ['source_addr_ton', 'Source TON'],
    ['source_addr_npi', 'Source NPI'],
    ['dest_addr_ton', 'Destination TON'],
    ['dest_addr_npi', 'Destination NPI'],
    ['registered_delivery', 'Registered delivery'],
    ['data_coding', 'Data coding'],
];

/** "+12064721696" → "+1 206 ••• 1696". */
function maskNumber(value) {
    // Only a provider's sender is masked, and only when it has one.
    const text = String(value);
    return text.length > 8 ? `${text.slice(0, 2)} ${text.slice(2, 5)} ••• ${text.slice(-4)}` : text;
}

/**
 * Platform › Messaging › SMS (PS3): providers as rows with Edit (a sheet) and
 * Test (a popover), routing rules as sentences, and SMS Guard linked from
 * here. Edits wait in a save bar.
 *
 * Keeps `Configure::Services`' state, endpoints and payload (this extends it),
 * so saving still sends every service value it loaded. Routing rules now go
 * with the SMS payload; before, the server kept the stored rules.
 */
export default class AdminSmsSettingsComponent extends ConfigureServicesComponent {
    @tracked saved = null;
    @tracked editing = null;
    @tracked testingProvider = null;
    @tracked addingRule = false;
    // Both set by toggleAddingRule before the form that reads them shows.
    @tracked newRulePrefix;
    @tracked newRuleProvider;
    @tracked editingRule = null;
    @tracked guard = null;
    // Set by edit() before the sheet that reads it opens.
    @tracked showAdvanced;
    @tracked availability = {};
    // Set with every test result, the only place it is read.
    @tracked testTook;

    constructor() {
        super(...arguments);
        this.loadConfigValues.last.then((config) => {
            this.availability = config?.sms?.available ?? {};
            this.snapshot();
        });
        this.fetch
            .get('sms-guard/settings')
            .then((response) => {
                this.guard = response?.settings ?? null;
            })
            .catch(() => null);
    }

    /** Routing rules go with the SMS payload, so they can be edited here. */
    get smsConfigForSave() {
        return { ...super.smsConfigForSave, routingRules: this.normalizedSms.routingRules };
    }

    get available() {
        return this.availability ?? {};
    }

    get defaultProvider() {
        return this.normalizedSms.defaultProvider;
    }

    /** Bound, so the template can call it as a helper. */
    nameOf = (key) => {
        return this.smsProviders.find((provider) => provider.key === key)?.name ?? key;
    };

    rulesFor(key) {
        return Object.entries(this.normalizedSms.routingRules)
            .filter(([, provider]) => provider === key)
            .map(([prefix]) => prefix);
    }

    /** Enabled providers and those the server can use; the rest wait behind Add provider. */
    get providerRows() {
        const providers = this.normalizedSms.providers;
        return this.smsProviders
            .map(({ key, name }) => {
                const config = providers[key] ?? {};
                const enabled = config.enabled === true;
                const isDefault = key === this.defaultProvider;
                const rules = this.rulesFor(key);
                const parts = [];
                if (isDefault) parts.push('Default');
                if (config.from) parts.push(`from ${maskNumber(config.from)}`);
                if (rules.length) parts.push(`Used by the ${rules.join(', ')} rule${rules.length > 1 ? 's' : ''}`);
                if (!enabled) parts.push(this.available[key]?.available ? 'Available' : 'Not installed on this server');
                if (!enabled && config.region) parts.push(config.region);
                return {
                    key,
                    name,
                    enabled,
                    isDefault,
                    sub: parts.join(' · '),
                    isAvailable: this.available[key]?.available !== false,
                    shown: enabled || this.available[key]?.available === true,
                };
            })
            .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || Number(b.enabled) - Number(a.enabled));
    }

    get shownProviders() {
        return this.providerRows.filter((row) => row.shown || row.key === this.editing);
    }

    get hiddenProviders() {
        return this.providerRows.filter((row) => !row.shown && row.key !== this.editing);
    }

    get rules() {
        return Object.entries(this.normalizedSms.routingRules).map(([prefix, provider]) => ({
            prefix,
            provider,
            providerName: this.nameOf(provider),
            isEditing: this.editingRule === prefix,
        }));
    }

    get editingRow() {
        return this.providerRows.find((row) => row.key === this.editing) ?? null;
    }

    get editingFields() {
        const config = this.normalizedSms.providers[this.editing] ?? {};
        return (PROVIDER_FIELDS[this.editing] ?? []).map(([key, label, options = {}]) => ({ key, label, value: config[key], ...options }));
    }

    get advancedFields() {
        const config = this.normalizedSms.providers.smpp;
        return SMPP_ADVANCED.map(([key, label]) => ({ key, label, value: config[key] }));
    }

    get guardSummary() {
        if (!this.guard) {
            return null;
        }
        if (!this.guard.enabled) {
            return { tone: 'neutral', label: 'Off', sub: 'Off · SMS is not budgeted' };
        }
        const mode = this.guard.mode === 'enforce' ? 'Enforcing' : 'Watching only';
        return {
            tone: this.guard.mode === 'enforce' ? 'ok' : 'info',
            label: this.guard.mode === 'enforce' ? 'Enforce' : 'Monitor',
            sub: `${mode} · budgets per destination, IP, organization`,
        };
    }

    get changes() {
        if (!this.saved) {
            return [];
        }
        const current = this.smsConfigForSave;
        const changes = [];
        if (current.defaultProvider !== this.saved.defaultProvider) changes.push('Default provider');
        for (const { key, name } of this.smsProviders) {
            if (JSON.stringify(current.providers[key] ?? {}) !== JSON.stringify(this.saved.providers[key] ?? {})) changes.push(name);
        }
        if (JSON.stringify(current.routingRules) !== JSON.stringify(this.saved.routingRules)) changes.push('Routing rules');
        return changes;
    }

    snapshot() {
        this.saved = JSON.parse(JSON.stringify(this.smsConfigForSave));
        this.savedTwilio = { sid: this.twilioSid, token: this.twilioToken, from: this.twilioFrom };
    }

    @action edit(key) {
        this.editing = key;
        this.smsSelectedProvider = key;
        this.testingProvider = null;
        this.showAdvanced = false;
    }

    @action closeEditor() {
        this.editing = null;
    }

    @action addProvider(event) {
        const key = event.target.value;
        event.target.value = '';
        if (key) {
            this.edit(key);
        }
    }

    @action setEnabled(key, enabled) {
        this.sms = this.updateSmsProvider(key, { enabled });
    }

    @action makeDefault(key) {
        this.sms = { ...this.normalizedSms, defaultProvider: key };
    }

    @action setField(key, field, event) {
        this.updateSmsProviderField(key, field, event);
    }

    @action setNumberField(key, field, event) {
        this.updateSmsProviderNumberField(key, field, event);
    }

    @action setTls(enabled) {
        this.sms = this.updateSmsProvider('smpp', { tls: enabled });
    }

    @action toggleAdvanced() {
        this.showAdvanced = !this.showAdvanced;
    }

    @action toggleTest(key) {
        this.testingProvider = this.testingProvider === key ? null : key;
        this.smsSelectedProvider = key;
        this.smsTestResponse = null;
    }

    @action setTestValue(key, event) {
        this[key] = event.target.value;
    }

    @task *sendTest() {
        const started = performance.now();
        yield this.testSmsProvider.perform();
        this.testTook = ((performance.now() - started) / 1000).toFixed(1);
    }

    get testSucceeded() {
        return this.smsTestResponse && this.smsTestResponse.status !== 'error';
    }

    setRules(rules) {
        this.sms = { ...this.normalizedSms, routingRules: rules };
    }

    @action toggleAddingRule() {
        this.addingRule = !this.addingRule;
        this.newRulePrefix = '';
        this.newRuleProvider = this.providerRows.find((row) => row.enabled && !row.isDefault)?.key ?? this.defaultProvider;
    }

    @action setNewRule(key, event) {
        this[key] = event.target.value;
    }

    @action addRule(event) {
        event?.preventDefault?.();
        const prefix = this.newRulePrefix.trim();
        if (!prefix) {
            return;
        }
        this.setRules({ ...this.normalizedSms.routingRules, [prefix.startsWith('+') ? prefix : `+${prefix}`]: this.newRuleProvider });
        this.addingRule = false;
    }

    @action editRule(prefix) {
        this.editingRule = this.editingRule === prefix ? null : prefix;
    }

    @action setRuleProvider(prefix, event) {
        this.setRules({ ...this.normalizedSms.routingRules, [prefix]: event.target.value });
    }

    @action removeRule(prefix) {
        // eslint-disable-next-line no-unused-vars
        const { [prefix]: removed, ...rest } = this.normalizedSms.routingRules;
        this.setRules(rest);
        this.editingRule = null;
    }

    @action discard() {
        this.sms = { ...this.normalizedSms, ...JSON.parse(JSON.stringify(this.saved)) };
        this.twilioSid = this.savedTwilio?.sid;
        this.twilioToken = this.savedTwilio?.token;
        this.twilioFrom = this.savedTwilio?.from;
        this.editing = null;
        this.editingRule = null;
        this.addingRule = false;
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
            this.notifications.success('SMS settings saved.');
        } catch (error) {
            this.notifications.serverError(error);
        }
    }
}
