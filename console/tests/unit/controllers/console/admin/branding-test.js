import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import Service from '@ember/service';

class NotificationsStub extends Service {
    successes = [];
    success(m) {
        this.successes.push(m);
    }
}

// A stand-in for the brand record: `set` mirrors Ember's, and `save` is controllable.
function brandModel(attrs = {}) {
    return {
        saved: 0,
        set(key, value) {
            this[key] = value;
        },
        save() {
            this.saved++;
            return this.saveResult ?? Promise.resolve();
        },
        ...attrs,
    };
}

module('Unit | Controller | console/admin/branding', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        const self = this;
        this.uploads = [];

        class FetchStub extends Service {
            uploadFile = {
                perform(file, options, onComplete) {
                    self.uploads.push({ file, options });
                    // the real task calls back with the stored file
                    onComplete(self.uploadedFile ?? { id: 'file_1', url: '/uploads/new.png' });
                    return Promise.resolve();
                },
            };
        }
        class ThemeStub extends Service {
            applied = [];
            setTheme(theme) {
                this.applied.push(theme);
            }
        }

        this.owner.register('service:notifications', NotificationsStub);
        this.owner.register('service:fetch', FetchStub);
        this.owner.register('service:theme', ThemeStub);

        this.controller = this.owner.lookup('controller:console/admin/branding');
        this.notifications = this.owner.lookup('service:notifications');
        this.theme = this.owner.lookup('service:theme');
        this.controller.model = brandModel();
    });

    test('it offers a light and dark theme', function (assert) {
        assert.deepEqual(this.controller.themeOptions, [
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
        ]);
    });

    test('setTheme records the choice on the model and applies it', function (assert) {
        this.controller.setTheme('dark');

        assert.strictEqual(this.controller.model.default_theme, 'dark', 'the model is updated');
        assert.deepEqual(this.theme.applied, ['dark'], 'the theme is applied immediately');
    });

    test('unset clears a single key', function (assert) {
        this.controller.model.set('logo_uuid', 'abc');

        this.controller.unset('logo_uuid');

        assert.strictEqual(this.controller.model.logo_uuid, null, 'it defaults to null');
    });

    test('unset clears every key in an array', function (assert) {
        this.controller.model.set('a', '1');
        this.controller.model.set('b', '2');

        this.controller.unset(['a', 'b']);

        // The recursive call passes `undefined`, which triggers the `newValue = null`
        // default parameter — so array clearing nulls the keys just like the single-key
        // form, and the explicit undefined has no effect.
        assert.strictEqual(this.controller.model.a, null);
        assert.strictEqual(this.controller.model.b, null);
    });

    test('unsetIcon clears the icon and restores the default image', function (assert) {
        this.controller.model.set('icon_uuid', 'abc');

        this.controller.unsetIcon();

        assert.strictEqual(this.controller.model.icon_uuid, null);
        assert.strictEqual(this.controller.model.icon_url, '/images/icon.png', 'the default icon is restored after clearing');
    });

    test('unsetLogo clears the logo and restores the default image', function (assert) {
        this.controller.model.set('logo_uuid', 'abc');

        this.controller.unsetLogo();

        assert.strictEqual(this.controller.model.logo_uuid, null);
        assert.strictEqual(this.controller.model.logo_url, '/images/fleetbase-logo-svg.svg', 'the default logo is restored after clearing');
    });

    test('save persists the brand and reports success', async function (assert) {
        await this.controller.save();

        assert.strictEqual(this.controller.model.saved, 1);
        assert.deepEqual(this.notifications.successes, ['Branding settings saved.']);
        assert.false(this.controller.isLoading, 'loading is cleared');
    });

    test('save restores the default images when the server clears them', async function (assert) {
        this.controller.model = brandModel({ logo_url: null, icon_url: null });

        await this.controller.save();

        assert.strictEqual(this.controller.model.logo_url, '/images/fleetbase-logo-svg.svg');
        assert.strictEqual(this.controller.model.icon_url, '/images/icon.png');
    });

    test('save leaves populated images alone', async function (assert) {
        this.controller.model = brandModel({ logo_url: '/custom-logo.png', icon_url: '/custom-icon.png' });

        await this.controller.save();

        assert.strictEqual(this.controller.model.logo_url, '/custom-logo.png');
        assert.strictEqual(this.controller.model.icon_url, '/custom-icon.png');
    });

    test('save clears the loading flag even when saving fails', async function (assert) {
        this.controller.model = brandModel({ saveResult: Promise.reject(new Error('nope')) });

        await this.controller.save().catch(() => {});

        assert.false(this.controller.isLoading, 'the finally block always runs');
        assert.deepEqual(this.notifications.successes, [], 'no success is reported');
    });

    test('uploadIcon stores the uploaded file on the model', async function (assert) {
        await this.controller.uploadIcon({ name: 'icon.png' });

        assert.deepEqual(this.uploads.at(-1).options, { path: 'uploads/system', type: 'system' });
        assert.strictEqual(this.controller.model.icon_uuid, 'file_1');
        assert.strictEqual(this.controller.model.icon_url, '/uploads/new.png');
        assert.false(this.controller.isLoading);
    });

    test('uploadLogo stores the uploaded file on the model', async function (assert) {
        await this.controller.uploadLogo({ name: 'logo.png' });

        assert.deepEqual(this.uploads.at(-1).options, { path: 'uploads/system', type: 'system' });
        assert.strictEqual(this.controller.model.logo_uuid, 'file_1');
        assert.strictEqual(this.controller.model.logo_url, '/uploads/new.png');
        assert.false(this.controller.isLoading);
    });
    test('changes names what differs from the snapshot, and Discard puts it back', function (assert) {
        assert.deepEqual(this.controller.changes, [], 'nothing to compare before a snapshot');

        this.controller.model = brandModel({ icon_uuid: 'icon_1', icon_url: '/icon.png', logo_uuid: null, default_theme: 'dark' });
        this.controller.snapshot();
        assert.deepEqual(this.controller.saved, { icon_uuid: 'icon_1', icon_url: '/icon.png', logo_uuid: null, logo_url: undefined, default_theme: 'dark', onboarding_text: undefined });
        assert.deepEqual(this.controller.changes, []);

        this.controller.model.set('logo_uuid', 'logo_1');
        this.controller.model.set('default_theme', 'light');
        this.controller.model.set('icon_url', '/other.png');
        assert.deepEqual(this.controller.changes, ['Logo', 'Default theme'], 'the URLs are not named');

        this.controller.discard();
        assert.deepEqual(this.controller.changes, []);
        assert.strictEqual(this.controller.model.icon_url, '/icon.png', 'the URL is put back too');
        assert.deepEqual(this.theme.applied, ['dark'], 'the saved theme is applied again');
    });

    test('Discard without a saved theme goes back to light, and no model has no changes', function (assert) {
        this.controller.model = brandModel({ icon_uuid: 'icon_1' });
        this.controller.snapshot();
        this.controller.model.set('logo_uuid', null);
        assert.deepEqual(this.controller.changes, [], 'a logo that was never set and one cleared are the same nothing');

        this.controller.model.set('icon_uuid', 'icon_2');
        assert.deepEqual(this.controller.changes, ['Icon']);
        this.controller.discard();
        assert.strictEqual(this.controller.model.icon_uuid, 'icon_1');
        assert.deepEqual(this.theme.applied, ['light']);

        this.controller.model = null;
        assert.deepEqual(this.controller.changes, []);
        this.controller.snapshot();
        assert.deepEqual(
            this.controller.saved,
            { icon_uuid: undefined, icon_url: undefined, logo_uuid: undefined, logo_url: undefined, default_theme: undefined, onboarding_text: undefined },
            'a snapshot of nothing'
        );
    });

    test('the onboarding text is a change of its own, and an emptied one is none', function (assert) {
        this.controller.model = brandModel({ onboarding_text: null });
        this.controller.snapshot();
        this.controller.model.set('onboarding_text', 'Rates may apply.');
        assert.deepEqual(this.controller.changes, ['Onboarding text']);

        this.controller.model.set('onboarding_text', '');
        assert.deepEqual(this.controller.changes, [], 'typed and removed again');

        this.controller.model.set('onboarding_text', 'Rates may apply.');
        this.controller.discard();
        assert.strictEqual(this.controller.model.onboarding_text, null);
    });
});
