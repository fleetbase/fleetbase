import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, settled, click, fillIn } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminMapsSettingsComponent from '@fleetbase/console/components/admin/maps-settings';

const KEY = 'AIzaSyExampleKey1234';

/**
 * Lets the task's fetch (a native promise, which settled() does not track) resolve.
 */
function flush() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

module('Integration | Component | admin/maps-settings', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.config = { awsKey: 'AKIA', awsSecret: 'secret', awsRegion: 'eu-west-1', ipinfoApiKey: 'ipinfo', googleMapsApiKey: KEY, googleMapsLocale: 'de', sentryDsn: 'dsn' };
        this.failPost = false;

        class FetchStub extends Service {
            get(path) {
                context.requests.push({ method: 'get', path });
                return context.pending ?? Promise.resolve(context.config);
            }
            post(path, payload) {
                context.requests.push({ method: 'post', path, payload });
                return context.failPost ? Promise.reject(new Error('post failed')) : Promise.resolve({ status: 'OK' });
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

        const captured = captureComponent(this.owner, 'admin/maps-settings', AdminMapsSettingsComponent);
        this.build = async () => {
            await render(hbs`<Admin::MapsSettings />`);
            await flush();
            await settled();
            return captured.instance;
        };
    });

    test('it shows the key masked and the locale, and has nothing to save', async function (assert) {
        const component = await this.build();

        assert.deepEqual(this.requests[0], { method: 'get', path: 'settings/services-config' });
        assert.deepEqual(component.saved, { key: KEY, locale: 'de' }, 'what loaded is what an edit is compared with');
        assert.strictEqual(component.maskedKey, 'set · ••••1234');
        assert.dom('[data-test-admin-maps]').containsText('set · ••••1234');
        assert.dom('[data-test-admin-maps]').containsText('locale de');
        assert.dom('#maps-google-key').doesNotExist('the key is not shown until Edit');
        assert.dom('#maps-google-locale').hasValue('de');
        assert.deepEqual(component.changes, []);
    });

    test('editing the key and locale lists both; discard puts them back', async function (assert) {
        const component = await this.build();

        await click('[data-test-admin-maps] button');
        assert.true(component.editingKey);
        assert.dom('#maps-google-key').hasValue(KEY);

        await fillIn('#maps-google-key', 'AIzaNewKey9999');
        await fillIn('#maps-google-locale', 'fr');
        assert.strictEqual(component.googleMapsApiKey, 'AIzaNewKey9999');
        assert.deepEqual(component.changes, ['Google Maps API key', 'Map locale']);

        component.discard();
        await settled();
        assert.strictEqual(component.googleMapsApiKey, KEY);
        assert.strictEqual(component.googleMapsLocale, 'de');
        assert.false(component.editingKey, 'the key is masked again');
        assert.deepEqual(component.changes, []);
    });

    test('a server with no key and no locale reads as not set, and a key typed counts as a change', async function (assert) {
        this.config = { googleMapsApiKey: null, googleMapsLocale: null };
        const component = await this.build();

        assert.deepEqual(component.saved, { key: '', locale: '' });
        assert.strictEqual(component.maskedKey, 'Not set');
        assert.dom('[data-test-admin-maps]').containsText('Not set');
        assert.dom('[data-test-admin-maps]').containsText('locale us', 'the default locale is named');
        assert.deepEqual(component.changes, [], 'null and blank are the same');

        await click('[data-test-admin-maps] button');
        await fillIn('#maps-google-key', 'AIzaFirstKey');
        assert.deepEqual(component.changes, ['Google Maps API key']);
    });

    test('before the settings load, there is nothing to compare', async function (assert) {
        const component = await this.build();
        component.saved = null;

        assert.deepEqual(component.changes, []);
    });

    test('saving sends every service value, then the bar clears', async function (assert) {
        const component = await this.build();

        await click('[data-test-admin-maps] button');
        await fillIn('#maps-google-key', 'AIzaNewKey9999');
        await component.saveAll.perform();
        await settled();

        const { path, payload } = this.requests.at(-1);
        assert.strictEqual(path, 'settings/services-config');
        assert.deepEqual(payload.googleMaps, { api_key: 'AIzaNewKey9999', locale: 'de' });
        assert.deepEqual(payload.aws, { key: 'AKIA', secret: 'secret', region: 'eu-west-1' }, 'the other services go back as they loaded');
        assert.deepEqual(payload.ipinfo, { api_key: 'ipinfo' });
        assert.deepEqual(payload.sentry, { dsn: 'dsn' });
        assert.ok(payload.sms, 'the SMS configuration goes too');
        assert.deepEqual(component.saved, { key: 'AIzaNewKey9999', locale: 'de' });
        assert.false(component.editingKey);
        assert.deepEqual(component.changes, []);
        assert.deepEqual(this.notifications().successes, ['Map settings saved.']);
    });

    test('a failed save keeps the edit', async function (assert) {
        const component = await this.build();

        await fillIn('#maps-google-locale', 'fr');
        this.failPost = true;
        await component.saveAll.perform();

        assert.deepEqual(component.changes, ['Map locale']);
        assert.deepEqual(this.notifications().errors, ['post failed']);
    });

    test('while the settings load, the settings bar is told of no changes', async function (assert) {
        let resolve;
        this.pending = new Promise((done) => (resolve = done));
        await render(hbs`<Admin::MapsSettings />`);
        const drafts = this.owner.lookup('service:settings-draft');

        assert.strictEqual(drafts.sources.length, 1);
        assert.deepEqual(drafts.editedSources, [], 'nothing loaded, nothing to compare');

        resolve(this.config);
        await flush();
        await settled();
        await fillIn('#maps-google-locale', 'fr');
        assert.deepEqual(drafts.editedSources[0].fields, ['Map locale']);
    });
});
