import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import Service from '@ember/service';
import config from '@fleetbase/console/config/environment';

class IntlStub extends Service {
    t(key) {
        return key;
    }
}

class NotificationsStub extends Service {
    successes = [];
    errors = [];
    success(m) {
        this.successes.push(m);
    }
    serverError(e) {
        this.errors.push(e);
    }
}

class ModalsManagerStub extends Service {
    lastOptions = null;
    shown = [];
    show(name, options) {
        this.shown.push(name);
        this.lastOptions = options;
        return Promise.resolve();
    }
    confirm(options) {
        this.shown.push('confirm');
        this.lastOptions = options;
        return Promise.resolve();
    }
}

function fakeModal() {
    return {
        loading: false,
        startLoading() {
            this.loading = true;
        },
        stopLoading() {
            this.loading = false;
        },
    };
}

module('Unit | Controller | console', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        const self = this;
        this.posted = [];
        this.shouldReject = false;

        class FetchStub extends Service {
            post(path, payload) {
                self.posted.push({ path, payload });
                return self.shouldReject ? Promise.reject(new Error('nope')) : Promise.resolve({});
            }
            flushRequestCache(path) {
                self.posted.push({ flushed: path });
            }
        }
        class SessionStub extends Service {
            invalidated = 0;
            invalidateWithLoader() {
                this.invalidated++;
                return Promise.resolve();
            }
        }

        this.owner.register('service:intl', IntlStub);
        this.owner.register('service:notifications', NotificationsStub);
        this.owner.register('service:modals-manager', ModalsManagerStub);
        this.owner.register('service:fetch', FetchStub);
        this.owner.register('service:session', SessionStub);

        this.controller = this.owner.lookup('controller:console');
        this.notifications = this.owner.lookup('service:notifications');
        this.modals = this.owner.lookup('service:modals-manager');
        this.session = this.owner.lookup('service:session');

        // The real one leaves the page.
        this.reloads = 0;
        this.controller.memberships.reload = () => this.reloads++;
    });

    hooks.afterEach(function () {
        window.sessionStorage.removeItem('fb-organization-opened');
    });

    test('the taskbar shows the package version', function (assert) {
        assert.strictEqual(this.controller.version, config.version);
        assert.ok(/^\d+\.\d+\.\d+/.test(this.controller.version), 'a plain semver, without build metadata');
    });

    test('currentRouteClass dasherizes the current route name', function (assert) {
        Object.defineProperty(this.controller.router, 'currentRouteName', { configurable: true, value: 'console.admin.organizations' });

        assert.strictEqual(this.controller.currentRouteClass, 'console-admin-organizations');
    });

    test('onAction dispatches to a matching controller method and ignores unknown ones', function (assert) {
        // viewChangelog is an @action, exposed as a getter — shadow it with a value.
        const called = [];
        Object.defineProperty(this.controller, 'viewChangelog', {
            configurable: true,
            value: (...args) => called.push(args),
        });

        this.controller.onAction('viewChangelog', 'a', 'b');
        assert.deepEqual(called, [['a', 'b']], 'the named action runs with its params');

        this.controller.onAction('notAFunction');
        assert.deepEqual(called, [['a', 'b']], 'an unknown action is a no-op');
    });

    test('invalidateSession stops the event and invalidates with the loader', async function (assert) {
        let prevented = false;

        await this.controller.invalidateSession(null, { preventDefault: () => (prevented = true) });

        assert.true(prevented, 'the link default is suppressed');
        assert.strictEqual(this.session.invalidated, 1);
    });

    test('invalidateSession signs out without an event, as the canvas account menu calls it', async function (assert) {
        await this.controller.onAction('invalidateSession');
        assert.strictEqual(this.session.invalidated, 1);
    });

    test('a sign-out that fails is reported', async function (assert) {
        const failure = new Error('offline');
        this.session.invalidateWithLoader = () => Promise.reject(failure);

        await this.controller.invalidateSession();

        assert.deepEqual(this.notifications.errors, [failure]);
    });

    test('viewChangelog opens the changelog modal without a decline button', function (assert) {
        this.controller.viewChangelog();

        assert.strictEqual(this.modals.shown.at(-1), 'modals/changelog');
        assert.true(this.modals.lastOptions.hideDeclineButton);
    });

    test('createOrJoinOrg opens the dialog, at a step when one is named', function (assert) {
        this.controller.createOrJoinOrg();
        assert.strictEqual(this.modals.shown.at(-1), 'modals/create-or-join-org');
        assert.strictEqual(this.modals.lastOptions.step, null);

        this.controller.onAction('createOrJoinOrg', 'code');
        assert.strictEqual(this.modals.lastOptions.step, 'code');

        this.controller.createOrJoinOrg({ id: 'menu-item' });
        assert.strictEqual(this.modals.lastOptions.step, null, 'a menu item is not a step');
    });

    test('switchOrganization opens the organization at once', async function (assert) {
        await this.controller.switchOrganization({ uuid: 'org_9', name: 'Acme' });

        assert.deepEqual(this.modals.shown, [], 'nothing is asked');
        assert.deepEqual(this.posted, [{ path: 'auth/switch-organization', payload: { next: 'org_9' } }, { flushed: 'auth/organizations' }]);
        assert.strictEqual(this.reloads, 1);
    });

    test('switchOrganization unwraps an array of organizations', async function (assert) {
        await this.controller.switchOrganization([{ uuid: 'org_first', name: 'First' }, { uuid: 'org_second' }]);

        assert.strictEqual(this.posted[0].payload.next, 'org_first', 'the first organization is used');
    });

    test('a failed switch is reported without reloading', async function (assert) {
        this.shouldReject = true;
        await this.controller.switchOrganization({ uuid: 'org_9', name: 'Acme' });

        assert.strictEqual(this.notifications.errors.length, 1);
        assert.strictEqual(this.reloads, 0);
    });

    module('with settings that are not saved', function (hooks) {
        hooks.beforeEach(function () {
            this.owner.lookup('service:settings-draft').mark('console.settings.index', 'Name');
        });

        test('switchOrganization asks first', async function (assert) {
            const { intl } = this.controller;
            this.controller.switchOrganization({ uuid: 'org_9', name: 'Acme' });

            assert.deepEqual(this.modals.shown, ['confirm']);
            assert.deepEqual(this.posted, [], 'nothing is switched yet');
            const { title, body, acceptButtonText, acceptButtonScheme, confirm } = this.modals.lastOptions;
            assert.strictEqual(title, intl.t('console.switch-organization.unsaved-title', { organizationName: 'Acme' }));
            assert.strictEqual(body, intl.t('console.switch-organization.unsaved-body'));
            assert.strictEqual(acceptButtonText, intl.t('console.switch-organization.unsaved-accept', { organizationName: 'Acme' }));
            assert.strictEqual(acceptButtonScheme, 'primary');

            const modal = fakeModal();
            await confirm(modal);
            assert.strictEqual(this.posted[0].payload.next, 'org_9');
            assert.strictEqual(this.reloads, 1);
            assert.true(modal.loading, 'it stays busy until the page has left');
        });

        test('a failed switch is reported and stops the modal loading', async function (assert) {
            this.shouldReject = true;
            this.controller.switchOrganization({ uuid: 'org_9', name: 'Acme' });

            const modal = fakeModal();
            await this.modals.lastOptions.confirm(modal);

            assert.strictEqual(this.notifications.errors.length, 1);
            assert.false(modal.loading);
            assert.strictEqual(this.reloads, 0);
        });
    });
});

module('Unit | Controller | console | layouts and defaults', function (hooks) {
    setupTest(hooks);

    test('the menus and organization list start empty', function (assert) {
        const controller = this.owner.lookup('controller:console');

        // Read before anything writes them: a @tracked initializer only runs on first access.
        assert.deepEqual(controller.organizations, []);
        assert.deepEqual(controller.menuItems, []);
        assert.deepEqual(controller.organizationMenuItems, []);
    });

    test('both layouts offer the switch to the other one', function (assert) {
        const controller = this.owner.lookup('controller:console');

        assert.deepEqual(
            controller.userMenuItems.map(({ action, params }) => [action, params]),
            [['switchLayout', 'canvas']],
            'the classic user menu switches to canvas'
        );
        assert.deepEqual(
            controller.accountLinks.map(({ action, params }) => [action, params]),
            [['switchLayout', ['classic']]],
            'the canvas account menu switches to classic'
        );
    });

    test('switchLayout saves the choice through the console-layout service', function (assert) {
        const controller = this.owner.lookup('controller:console');
        const calls = [];
        controller.consoleLayout.switchTo = (layout) => calls.push(layout);

        controller.onAction('switchLayout', 'classic');
        controller.switchLayout('canvas');

        assert.deepEqual(calls, ['classic', 'canvas']);
    });
});
