import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';

const DISMISS_KEY = 'fleetbase:update-notice:dismissed:0.9.4';

function status(overrides = {}) {
    return {
        enabled: true,
        checked: true,
        current: '0.9.0',
        latest: '0.9.4',
        update_available: true,
        unsupported: false,
        security: false,
        security_advisories: [],
        level: 'info',
        release_notes_url: 'https://github.com/fleetbase/fleetbase/releases/tag/v0.9.4',
        upgrade_guide_url: null,
        ...overrides,
    };
}

/**
 * Registers the two services the notice reads and returns the paths it requested.
 */
function registerServices(owner, { isAdmin = true, response = status() } = {}) {
    const requested = [];

    class FetchStub extends Service {
        get(path) {
            requested.push(path);
            return response instanceof Error ? Promise.reject(response) : Promise.resolve(response);
        }
    }
    class CurrentUserStub extends Service {
        isAdmin = isAdmin;
    }

    owner.register('service:fetch', FetchStub);
    owner.register('service:current-user', CurrentUserStub);

    return requested;
}

module('Integration | Component | update-notice', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(async function () {
        // Components using {{t}} need the locale resolved before render, otherwise
        // ember-intl sets _locale mid-render and trips the tracked-property assertion.
        await this.owner.lookup('service:intl').setLocale('en-us');
    });

    test('an administrator is told a newer release is available', async function (assert) {
        const requested = registerServices(this.owner);

        await render(hbs`<UpdateNotice />`);

        assert.deepEqual(requested, ['updates/status']);
        assert.dom('.update-notice').hasAttribute('data-level', 'info');
        assert.dom('.update-notice-message').hasText('Fleetbase 0.9.4 is available. This install is running 0.9.0.');
        assert.dom('.update-notice-release-notes').hasAttribute('href', 'https://github.com/fleetbase/fleetbase/releases/tag/v0.9.4');
        assert.dom('.update-notice-upgrade-guide').doesNotExist('a link the manifest did not give is not rendered');
        assert.dom('.update-notice-advisory').doesNotExist();
        assert.dom('#update-notice-dismiss-button').exists('an ordinary update can be dismissed');
        assert.dom('#update-notice-dismiss-button').hasAttribute('aria-label', 'Dismiss', 'an icon button carries its name');
        assert.dom('.update-notice-icon').exists();
    });

    test('dismissing an update hides it and remembers the release', async function (assert) {
        registerServices(this.owner);

        await render(hbs`<UpdateNotice />`);
        await click('#update-notice-dismiss-button');

        assert.dom('.update-notice').doesNotExist();
        assert.strictEqual(window.localStorage.getItem(DISMISS_KEY), '1');
    });

    test('a dismissed release stays hidden', async function (assert) {
        window.localStorage.setItem(DISMISS_KEY, '1');
        registerServices(this.owner);

        await render(hbs`<UpdateNotice />`);

        assert.dom('.update-notice').doesNotExist();
    });

    test('dismissing one release does not hide the next', async function (assert) {
        window.localStorage.setItem(DISMISS_KEY, '1');
        registerServices(this.owner, { response: status({ latest: '0.9.5' }) });

        await render(hbs`<UpdateNotice />`);

        assert.dom('.update-notice-message').hasText('Fleetbase 0.9.5 is available. This install is running 0.9.0.');
    });

    test('an unsupported version is a warning that cannot be dismissed', async function (assert) {
        window.localStorage.setItem(DISMISS_KEY, '1');
        registerServices(this.owner, {
            response: status({ current: '0.7.9', unsupported: true, level: 'warning', upgrade_guide_url: 'https://docs.fleetbase.io/upgrading' }),
        });

        await render(hbs`<UpdateNotice />`);

        assert.dom('.update-notice').hasAttribute('data-level', 'warning', 'an earlier dismissal does not hide it');
        assert.dom('.update-notice-message').hasText('Fleetbase 0.7.9 is no longer supported. Upgrade to 0.9.4 to keep receiving fixes.');
        assert.dom('.update-notice-upgrade-guide').hasAttribute('href', 'https://docs.fleetbase.io/upgrading');
        assert.dom('#update-notice-dismiss-button').doesNotExist();
    });

    test('a missing security fix is critical, lists the advisories and cannot be dismissed', async function (assert) {
        registerServices(this.owner, {
            response: status({
                security: true,
                level: 'critical',
                security_advisories: [
                    { fixed_in: '0.9.2', summary: 'Token leak in webhooks', url: 'https://github.com/fleetbase/fleetbase/security/advisories/2' },
                    { fixed_in: '0.9.3', summary: null, url: null },
                ],
            }),
        });

        await render(hbs`<UpdateNotice />`);

        assert.dom('.update-notice').hasAttribute('data-level', 'critical');
        assert.dom('.update-notice-message').hasText('Fleetbase 0.9.0 is missing a security fix. Upgrade to 0.9.4 as soon as you can.');
        assert.dom('.update-notice-advisory').exists({ count: 2 });
        assert.dom('.update-notice-advisory').includesText('Fixed in 0.9.2: Token leak in webhooks');
        assert.dom('.update-notice-advisory a').exists({ count: 1 }, 'only an advisory with a link gets one');
        assert.dom('#update-notice-dismiss-button').doesNotExist();
    });

    test('nothing is shown when the install is up to date', async function (assert) {
        registerServices(this.owner, { response: status({ current: '0.9.4', update_available: false, level: 'none' }) });

        await render(hbs`<UpdateNotice />`);

        assert.dom('.update-notice').doesNotExist();
    });

    test('nothing is shown, and nothing is reported, when the check fails', async function (assert) {
        const requested = registerServices(this.owner, { response: new Error('updates endpoint unavailable') });

        await render(hbs`<UpdateNotice />`);

        assert.deepEqual(requested, ['updates/status']);
        assert.dom('.update-notice').doesNotExist();
    });

    test('someone who is not an administrator is never asked', async function (assert) {
        const requested = registerServices(this.owner, { isAdmin: false });

        await render(hbs`<UpdateNotice />`);

        assert.deepEqual(requested, [], 'the admin-only endpoint is not called');
        assert.dom('.update-notice').doesNotExist();
    });
});
