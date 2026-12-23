import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminSmsGuardSettingsComponent from '@fleetbase/console/components/admin/sms-guard-settings';

/** Lets the component's native promise chains (which settled() does not track) resolve. */
async function flush(times = 3) {
    for (let i = 0; i < times; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
}

const SETTINGS = {
    enabled: true,
    mode: 'monitor',
    alert_emails: ['ops@example.test'],
    validation: { blocked_countries: ['kp'], blocked_prefixes: ['+881'] },
    limits: {
        destination: { cooldown_seconds: 60, per_hour: 3, per_day: 5 },
        ip: { per_15_minutes: 6, per_day: 30 },
        company: { per_minute: 10, per_hour: 60, per_day: 200 },
        probation: { days: 7, per_day: 20 },
        platform: { public: { per_hour: 1500, per_day: 10000 } },
    },
    breaker: { pause_minutes: 60, distinct_destinations_per_10m: 25, new_country_min_sends: 10, conversion_min_issued: 20, conversion_min_percent: 10 },
    overrides: [
        { company_uuid: 'company-1', company_id: 'company_abc', company_name: 'Acme Pharma', unlimited: false, per_day: 600, allowed_countries: ['GB', 'FR'], note: 'bulk' },
        { company_uuid: 'company-2', company_id: 'company_def', unlimited: true },
        { company_uuid: 'company-3', per_day: null },
    ],
};

module('Integration | Component | admin/sms-guard-settings', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.settingsResponse = () =>
            Promise.resolve({
                settings: SETTINGS,
                defaults: SETTINGS,
                pauses: [
                    { scope: 'company:company-2', auto: true, platform: false, company_name: 'Beta' },
                    { scope: 'platform', auto: false, platform: true },
                ],
                ledger_available: true,
            });

        class FetchStub extends Service {
            get(path) {
                context.requests.push({ method: 'get', path });
                return path === 'sms-guard/usage' ? Promise.resolve({ usage: [] }) : context.settingsResponse();
            }
        }
        class NotificationsStub extends Service {
            success() {}
            serverError() {}
        }
        this.owner.register('service:fetch', FetchStub);
        this.owner.register('service:notifications', NotificationsStub);

        const captured = captureComponent(this.owner, 'admin/sms-guard-settings', AdminSmsGuardSettingsComponent);
        this.build = async () => {
            await render(hbs`<Admin::SmsGuardSettings />`);
            await flush();
            return captured.instance;
        };
    });

    test('it loads the per-IP budget with the rest, and sends it back', async function (assert) {
        const component = await this.build();

        assert.strictEqual(component.ipPer15Minutes, 6);
        assert.strictEqual(component.ipPerDay, 30);
        assert.deepEqual(component.payload().limits.ip, { per_15_minutes: 6, per_day: 30 });
        assert.deepEqual(component.changes, []);
        assert.dom('[data-test-admin-sms-guard]').exists();
    });

    test('the mode is one choice', async function (assert) {
        const component = await this.build();

        assert.strictEqual(component.modeValue, 'monitor');
        assert.strictEqual(component.modeSub, 'Every message goes through; what would be refused is logged');

        component.setMode('enforce');
        assert.true(component.enabled);
        assert.strictEqual(component.modeSub, 'Refuses over-budget messages and pauses abusers');

        component.setMode('off');
        assert.false(component.enabled);
        assert.strictEqual(component.modeValue, 'off');
        assert.strictEqual(component.modeSub, 'Nothing is refused or counted');
        assert.strictEqual(component.mode, 'enforce', 'off keeps the mode for when it is turned back on');
        assert.deepEqual(component.changes, ['Mode']);
    });

    test('every part of the payload is named in the save bar, and discard brings back what was loaded', async function (assert) {
        const component = await this.build();

        component.set('destinationPerDay', { target: { value: '6' } });
        component.set('ipPerDay', '40');
        component.set('companyPerDay', '300');
        component.set('probationDays', '3');
        component.set('platformPerDay', '9000');
        component.set('pauseMinutes', '30');
        component.set('alertEmails', 'ops@example.test, sec@example.test');
        component.setBlockKind({ target: { value: 'country' } });
        component.set('blockValue', 'ru');
        component.addBlocked();
        component.setOverride(component.overrides[0], 'note', { target: { value: 'nightly' } });
        assert.deepEqual(component.changes, [
            'Per destination',
            'Per IP address',
            'Per organization',
            'New organizations',
            'Whole platform',
            'Circuit breaker',
            'Blocked destinations',
            'Alert emails',
            'Organization exceptions',
        ]);

        component.discard();
        assert.deepEqual(component.changes, []);
        assert.strictEqual(component.overrides[0].note, 'bulk');
    });

    test('blocked destinations are one list of countries and number prefixes', async function (assert) {
        const component = await this.build();

        assert.deepEqual(component.blocked, [
            { kind: 'country', kindLabel: 'Country', value: 'KP' },
            { kind: 'prefix', kindLabel: 'Number prefix', value: '+881' },
        ]);

        let prevented = false;
        component.blockValue = '  ';
        component.addBlocked({ preventDefault: () => (prevented = true) });
        assert.true(prevented, 'the form does not submit');
        assert.strictEqual(component.blocked.length, 2, 'a blank entry adds nothing');

        component.blockValue = 'kp';
        component.addBlocked();
        assert.strictEqual(component.blockedCountries, 'KP', 'a country already blocked is not added twice');

        component.setBlockKind({ target: { value: 'prefix' } });
        component.blockValue = '882';
        component.addBlocked({});
        component.blockValue = '+883';
        component.addBlocked();
        assert.strictEqual(component.blockedPrefixes, '+881, +882, +883', 'a prefix gets its +');
        assert.strictEqual(component.blockValue, '');

        component.removeBlocked({ kind: 'country', value: 'KP' });
        component.removeBlocked({ kind: 'prefix', value: '+882' });
        assert.strictEqual(component.blockedCountries, '');
        assert.strictEqual(component.blockedPrefixes, '+881, +883');
    });

    test('organization exceptions and pauses as rows', async function (assert) {
        const component = await this.build();

        assert.deepEqual(
            component.exceptionRows.map(({ name, budget, countries, isEditing }) => [name, budget, countries, isEditing]),
            [
                ['Acme Pharma', '600 / day', 'GB, FR', false],
                ['company_def', 'Unlimited', 'Any', false],
                ['company-3', 'No daily limit', 'Any', false],
            ]
        );
        component.overrides[2].per_day = '';
        assert.strictEqual(component.exceptionRows[2].budget, 'No daily limit', 'a cleared budget is no limit');

        assert.deepEqual(
            component.pauseRowsShown.map(({ label, setBy }) => [label, setBy]),
            [
                ['Beta', 'Breaker'],
                ['Whole platform', 'Administrator'],
            ]
        );

        component.togglePausing();
        assert.true(component.pausing);
        component.togglePausing();
        assert.false(component.pausing);
    });

    test('adding, editing and removing exceptions', async function (assert) {
        const component = await this.build();
        const [acme, beta] = component.overrides;

        component.edit(acme);
        assert.true(component.exceptionRows[0].isEditing);
        component.edit(acme);
        assert.strictEqual(component.editing, null);

        component.toggleAdding();
        assert.true(component.adding);
        component.pick({ uuid: 'company-9', public_id: 'company_xyz', name: 'Zeta' });
        assert.false(component.adding);
        assert.strictEqual(component.editing.company_uuid, 'company-9');

        component.setOverride(component.editing, 'unlimited', true);
        assert.true(component.editing.unlimited);

        component.remove(component.editing);
        assert.strictEqual(component.editing, null, 'removing the open exception closes it');
        component.edit(acme);
        component.remove(beta);
        assert.strictEqual(component.editing, acme, 'removing another leaves the open one');
        await settled();

        component.overrides = [];
        component.pick(null);
        assert.strictEqual(component.editing, null, 'a pick that adds nothing opens nothing');
    });

    test('a server without the per-IP budget leaves it blank; discard before a load falls back to the defaults', async function (assert) {
        const { ip, ...limits } = SETTINGS.limits;
        void ip;
        this.settingsResponse = () => Promise.resolve({ settings: { ...SETTINGS, limits } });
        const component = await this.build();

        assert.strictEqual(component.ipPer15Minutes, null);
        assert.strictEqual(component.ipPerDay, null);
        assert.deepEqual(component.payload().limits.ip, { per_15_minutes: null, per_day: null });

        component.lastResponse = null;
        component.discard();
        assert.strictEqual(component.mode, 'enforce', 'the defaults stand in for the missing answer');
        assert.strictEqual(component.ipPerDay, null);
    });

    test('an empty answer is taken as no settings', async function (assert) {
        this.settingsResponse = () => Promise.resolve(undefined);
        const component = await this.build();

        assert.true(component.enabled);
        assert.strictEqual(component.ipPer15Minutes, null);
        assert.deepEqual(component.changes, []);
    });

    test('a failed load keeps the default budgets, and there is nothing to save', async function (assert) {
        this.settingsResponse = () => Promise.reject(new Error('load failed'));
        const component = await this.build();

        assert.strictEqual(component.saved, null);
        assert.deepEqual(component.changes, []);
        assert.deepEqual(component.payload().limits.ip, { per_15_minutes: 5, per_day: 20 }, 'the per-IP budget starts at 5 per 15 minutes and 20 a day');
        assert.false(component.adding);
        assert.strictEqual(component.editing, null);
    });
});
