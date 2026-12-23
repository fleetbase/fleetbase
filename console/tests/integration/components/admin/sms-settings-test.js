import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminSmsSettingsComponent from '@fleetbase/console/components/admin/sms-settings';

/** Lets the component's native promise chains (which settled() does not track) resolve. */
async function flush(times = 3) {
    for (let i = 0; i < times; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
}

function servicesConfig() {
    return {
        twilioSid: 'AC123',
        twilioToken: 'token',
        twilioFrom: '+12064721696',
        sms: {
            defaultProvider: 'twilio',
            routingRules: { '+976': 'callpro', '+977': 'callpro', '+65': 'vonage' },
            providers: {
                twilio: { enabled: true },
                callpro: { enabled: true, from: '1234' },
                vonage: { enabled: false },
                messagebird: null,
                aws_sns: { enabled: false, region: 'eu-west-1' },
            },
            available: { vonage: { available: true }, aws_sns: { available: false }, messagebird: { available: false } },
        },
    };
}

module('Integration | Component | admin/sms-settings', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.config = () => Promise.resolve(servicesConfig());
        this.guard = () => Promise.resolve({ settings: { enabled: true, mode: 'enforce' } });
        this.post = () => Promise.resolve({ status: 'ok', message: 'Queued.' });

        class FetchStub extends Service {
            get(path) {
                context.requests.push({ method: 'get', path });
                return path === 'sms-guard/settings' ? context.guard() : context.config();
            }
            post(path, payload) {
                context.requests.push({ method: 'post', path, payload });
                return context.post(path);
            }
        }
        class NotificationsStub extends Service {
            successes = [];
            errors = [];
            success(message) {
                this.successes.push(message);
            }
            serverError(error) {
                this.errors.push(error.message);
            }
        }
        this.owner.register('service:fetch', FetchStub);
        this.owner.register('service:notifications', NotificationsStub);
        this.notifications = () => this.owner.lookup('service:notifications');
        this.owner.setupRouter();

        const captured = captureComponent(this.owner, 'admin/sms-settings', AdminSmsSettingsComponent);
        this.build = async () => {
            await render(hbs`<Admin::SmsSettings />`);
            await flush();
            return captured.instance;
        };
    });

    test('providers are rows: the default first, then the enabled, with their numbers and rules', async function (assert) {
        const component = await this.build();
        const rows = Object.fromEntries(component.providerRows.map((row) => [row.key, row]));

        assert.deepEqual(
            component.providerRows.slice(0, 2).map((row) => row.key),
            ['twilio', 'callpro']
        );
        assert.strictEqual(rows.twilio.sub, 'Default · from +1 206 ••• 1696');
        assert.strictEqual(rows.callpro.sub, 'from 1234 · Used by the +976, +977 rules');
        assert.strictEqual(rows.vonage.sub, 'Used by the +65 rule · Available');
        assert.strictEqual(rows.aws_sns.sub, 'Not installed on this server · eu-west-1');
        assert.strictEqual(rows.messagebird.sub, 'Not installed on this server', 'a provider the server sent as null is an empty one');
        assert.false(rows.aws_sns.isAvailable);
        assert.true(rows.smpp.isAvailable, 'a provider the server says nothing about is not ruled out');

        assert.deepEqual(
            component.shownProviders.map((row) => row.key),
            ['twilio', 'callpro', 'vonage']
        );
        assert.deepEqual(
            component.hiddenProviders.map((row) => row.key),
            ['messagebird', 'aws_sns', 'smpp', 'custom_http']
        );
        assert.dom('[data-test-sms-provider="callpro"]').containsText('Enabled');
        assert.dom('[data-test-sms-provider="vonage"]').containsText('Off');

        component.addProvider({ target: { value: 'smpp' } });
        assert.strictEqual(component.editing, 'smpp');
        assert.true(
            component.shownProviders.some((row) => row.key === 'smpp'),
            'the provider being set up shows'
        );
        assert.false(component.hiddenProviders.some((row) => row.key === 'smpp'));

        const select = { target: { value: '' } };
        component.addProvider(select);
        assert.strictEqual(component.editing, 'smpp', 'the placeholder choice opens nothing');
    });

    test('the sheet edits a provider; the save bar names what changed', async function (assert) {
        const component = await this.build();
        assert.strictEqual(component.editingRow, null);
        assert.deepEqual(component.editingFields, []);
        assert.deepEqual(component.changes, []);

        component.toggleTest('twilio');
        component.edit('twilio');
        assert.strictEqual(component.testingProvider, null);
        assert.strictEqual(component.editingRow.key, 'twilio');
        assert.deepEqual(
            component.editingFields.map(({ key, value, secret }) => [key, value, Boolean(secret)]),
            [
                ['sid', 'AC123', false],
                ['token', 'token', true],
                ['from', '+12064721696', false],
            ]
        );
        await settled();
        assert.dom('[data-test-sms-sheet="twilio"]').exists();

        component.setField('twilio', 'from', { target: { value: '+15550000000' } });
        component.makeDefault('callpro');
        component.setEnabled('vonage', true);
        assert.deepEqual(component.changes, ['Default provider', 'Twilio', 'Vonage']);

        component.edit('smpp');
        component.setNumberField('smpp', 'port', { target: { value: '2775' } });
        component.setTls(true);
        component.toggleAdvanced();
        assert.true(component.showAdvanced);
        assert.strictEqual(component.advancedFields.find((field) => field.key === 'source_addr_ton').value, 5);
        assert.strictEqual(component.normalizedSms.providers.smpp.port, 2775);
        assert.true(component.normalizedSms.providers.smpp.tls);
        await settled();

        component.closeEditor();
        assert.strictEqual(component.editing, null);

        component.discard();
        assert.deepEqual(component.changes, []);
        assert.strictEqual(component.twilioFrom, '+12064721696');
        assert.strictEqual(component.defaultProvider, 'twilio');
    });

    test('routing rules are added, edited and removed, and saved with the SMS settings', async function (assert) {
        const component = await this.build();

        assert.deepEqual(
            component.rules.map(({ prefix, providerName }) => [prefix, providerName]),
            [
                ['+976', 'CallPro/MessagePro.mn'],
                ['+977', 'CallPro/MessagePro.mn'],
                ['+65', 'Vonage'],
            ]
        );
        assert.strictEqual(component.nameOf('carrier-pigeon'), 'carrier-pigeon', 'an unknown provider by its key');

        component.toggleAddingRule();
        assert.true(component.addingRule);
        assert.strictEqual(component.newRuleProvider, 'callpro', 'a new rule starts on an enabled provider that is not the default');

        let prevented = false;
        component.addRule({ preventDefault: () => (prevented = true) });
        assert.true(prevented);
        assert.true(component.addingRule, 'a blank prefix adds nothing');

        component.setNewRule('newRulePrefix', { target: { value: '61' } });
        component.setNewRule('newRuleProvider', { target: { value: 'vonage' } });
        component.addRule();
        assert.false(component.addingRule);
        assert.strictEqual(component.normalizedSms.routingRules['+61'], 'vonage', 'the prefix gets its +');

        component.toggleAddingRule();
        component.newRulePrefix = '+44';
        component.addRule({});
        assert.strictEqual(component.normalizedSms.routingRules['+44'], 'callpro');

        component.editRule('+65');
        assert.true(component.rules.find((rule) => rule.prefix === '+65').isEditing);
        component.setRuleProvider('+65', { target: { value: 'twilio' } });
        component.editRule('+65');
        assert.strictEqual(component.editingRule, null);
        component.removeRule('+977');
        assert.deepEqual(Object.keys(component.normalizedSms.routingRules), ['+976', '+65', '+61', '+44']);
        assert.deepEqual(component.changes, ['Routing rules']);
        await settled();
        assert.dom('[data-test-sms-rule="+61"]').exists();

        await component.saveAll.perform();
        const { path, payload } = this.requests.at(-1);
        assert.strictEqual(path, 'settings/services-config');
        assert.deepEqual(payload.sms.routingRules, { '+976': 'callpro', '+65': 'twilio', '+61': 'vonage', '+44': 'callpro' });
        assert.deepEqual(payload.twilio, { sid: 'AC123', token: 'token', from: '+12064721696' });
        assert.deepEqual(component.changes, []);
        assert.deepEqual(this.notifications().successes, ['SMS settings saved.']);

        this.post = () => Promise.reject(new Error('save failed'));
        await component.saveAll.perform();
        assert.deepEqual(this.notifications().errors, ['save failed']);
    });

    test('with only the default enabled, a new rule starts on the default', async function (assert) {
        this.config = () => Promise.resolve({ sms: { defaultProvider: 'vonage', providers: { vonage: { enabled: true } } } });
        const component = await this.build();

        component.toggleAddingRule();
        assert.strictEqual(component.newRuleProvider, 'vonage');
        assert.deepEqual(component.available, {}, 'a server that sends no availability');
    });

    test('a test SMS goes through the chosen provider', async function (assert) {
        const component = await this.build();

        component.toggleTest('callpro');
        assert.strictEqual(component.testingProvider, 'callpro');
        assert.strictEqual(component.smsSelectedProvider, 'callpro');
        component.setTestValue('smsTestPhone', { target: { value: '+97699112233' } });
        await settled();
        assert.dom('[data-test-sms-test-popover]').exists();
        assert.notOk(component.testSucceeded);

        await component.sendTest.perform();
        const { path, payload } = this.requests.at(-1);
        assert.strictEqual(path, 'settings/test-sms-provider-config');
        assert.strictEqual(payload.provider, 'callpro');
        assert.ok(component.testSucceeded);
        assert.ok(/^\d+\.\d$/.test(component.testTook));
        await settled();
        assert.dom('[data-test-sms-test-popover]').containsText('Queued.');

        component.smsTestResponse = { status: 'error', message: 'Bad number.' };
        assert.false(component.testSucceeded);

        component.toggleTest('callpro');
        assert.strictEqual(component.testingProvider, null);
        assert.strictEqual(component.smsTestResponse, null);
    });

    test('SMS Guard is summarized from its settings', async function (assert) {
        const component = await this.build();
        assert.deepEqual(component.guardSummary, { tone: 'ok', label: 'Enforce', sub: 'Enforcing · budgets per destination, IP, organization' });

        component.guard = { enabled: true, mode: 'monitor' };
        assert.deepEqual(component.guardSummary, { tone: 'info', label: 'Monitor', sub: 'Watching only · budgets per destination, IP, organization' });

        component.guard = { enabled: false };
        assert.deepEqual(component.guardSummary, { tone: 'neutral', label: 'Off', sub: 'Off · SMS is not budgeted' });
    });

    test('without SMS Guard settings there is no summary', async function (assert) {
        this.guard = () => Promise.resolve(null);
        const component = await this.build();
        assert.strictEqual(component.guard, null);
        assert.strictEqual(component.guardSummary, null);
    });

    test('a failed guard request leaves no summary', async function (assert) {
        this.guard = () => Promise.reject(new Error('forbidden'));
        const component = await this.build();
        assert.strictEqual(component.guardSummary, null);
    });

    test('a failed load leaves no availability, and discard keeps an empty baseline', async function (assert) {
        this.config = () => Promise.reject(new Error('load failed'));
        const component = await this.build();

        assert.deepEqual(this.notifications().errors, ['load failed']);
        assert.deepEqual(component.availability, {});
        assert.ok(component.saved, 'the blank form is the baseline');

        component.availability = null;
        assert.deepEqual(component.available, {});
    });

    test('while the settings load there is nothing to save', async function (assert) {
        let answer;
        this.config = () => new Promise((resolve) => (answer = () => resolve(servicesConfig())));
        const component = await this.build();

        assert.strictEqual(component.saved, null);
        assert.deepEqual(component.changes, []);

        answer();
        await flush();
        assert.ok(component.saved, 'the loaded settings become the baseline');
        assert.deepEqual(component.changes, []);
    });
});
