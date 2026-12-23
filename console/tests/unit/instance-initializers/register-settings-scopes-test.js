import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import { initialize, byIndex, adminDocsFor } from '@fleetbase/console/instance-initializers/register-settings-scopes';
import { settingsScopeOf, reportsDrafts } from '@fleetbase/ember-ui/utils/settings-page';
import windowDocsFor from '@fleetbase/ember-ui/utils/window-docs';

/**
 * The scopes are module state in ember-ui, so each test registers them against a stand-in
 * application instance and puts the test owner's back when it is done.
 */
module('Unit | Instance Initializer | register-settings-scopes', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        const self = this;
        this.menuItems = {};
        this.menuPanels = {};
        this.navigation = { groups: [], extensions: [] };
        this.services = {
            'service:intl': { t: (key) => `t(${key})` },
            'service:universe/menu-service': {
                getMenuItems: (registry) => self.menuItems[registry],
                getMenuPanels: (registry) => self.menuPanels[registry],
            },
            'service:admin-navigation': this.navigation,
        };
        this.lookups = [];
        this.appInstance = {
            lookup: (name) => {
                this.lookups.push(name);
                return this.services[name];
            },
        };
    });

    hooks.afterEach(function () {
        initialize(this.owner);
    });

    test('byIndex orders by index, keeps registration order for ties, and puts pages without one last', function (assert) {
        const items = [
            { id: 'none' },
            { id: 'two', index: 2 },
            { id: 'null', index: null },
            { id: 'one-a', index: '1' },
            { id: 'word', index: 'first' },
            { id: 'one-b', index: 1 },
            { id: 'zero', index: 0 },
        ];
        assert.deepEqual(
            byIndex(items).map((item) => item.id),
            ['zero', 'one-a', 'one-b', 'two', 'none', 'null', 'word']
        );
        assert.deepEqual(byIndex([]), []);
    });

    test('only the intl service is looked up at boot', function (assert) {
        initialize(this.appInstance);
        assert.deepEqual(this.lookups, ['service:intl']);
    });

    test('the organization’s settings: its pages, then extensions’ items and panels', function (assert) {
        this.menuItems['console:settings'] = [
            { title: 'Billing', slug: 'billing', view: 'plans', icon: 'credit-card', index: 2 },
            { title: 'Panel item', slug: 'panel', _isPanelItem: true },
            { title: 'Licenses', slug: 'licenses', icon: 'id-card', index: 1 },
        ];
        this.menuPanels['console:settings'] = [{ title: 'Portal', items: [{ title: 'Customer portal', slug: 'portal', view: 'general', icon: 'store' }] }, { title: 'Empty' }];

        initialize(this.appInstance);
        const scope = settingsScopeOf('console.settings.two-fa');

        assert.strictEqual(scope.route, 'console.settings');
        assert.strictEqual(scope.title, 't(common.organization)');
        assert.deepEqual(
            scope.pages.map((page) => [page.id, page.title, page.route]),
            [
                ['organization', 't(common.organization)', 'console.settings.index'],
                ['two-fa', 't(common.two-factor)', 'console.settings.two-fa'],
                ['auth', 't(common.authentication)', 'console.settings.auth'],
                ['notifications', 't(common.notifications)', 'console.settings.notifications'],
                ['console.settings.virtual:licenses:', 'Licenses', 'console.settings.virtual'],
                ['console.settings.virtual:billing:plans', 'Billing', 'console.settings.virtual'],
                ['console.settings.virtual:portal:general', 'Customer portal', 'console.settings.virtual'],
            ]
        );
        assert.deepEqual(scope.pages[4], {
            id: 'console.settings.virtual:licenses:',
            title: 'Licenses',
            icon: 'id-card',
            route: 'console.settings.virtual',
            slug: 'licenses',
            view: undefined,
            group: null,
        });
        assert.strictEqual(scope.pages[6].group, 'Portal', 'a panel’s items carry its title');
        assert.false(reportsDrafts('console.settings.index'));
    });

    test('the account: its pages, and none from extensions when there are none', function (assert) {
        initialize(this.appInstance);
        const scope = settingsScopeOf('console.account.index');

        assert.strictEqual(scope.title, 't(common.account)');
        assert.deepEqual(
            scope.pages.map((page) => [page.id, page.title, page.route]),
            [
                ['profile', 't(common.profile)', 'console.account.index'],
                ['auth', 'Sign-in & security', 'console.account.auth'],
                ['organizations', 'Organizations', 'console.account.organizations'],
            ]
        );
    });

    test('System admin: every group’s pages and every extension’s, route pages and panel pages', function (assert) {
        this.navigation.groups = [
            { slug: 'overview', title: null, pages: [{ id: 'overview', title: 'Overview', icon: 'wave-square', route: 'console.admin.index', badge: { count: 2 } }] },
            { slug: 'platform', title: 'Platform', pages: [{ id: 'platform:messaging', title: 'Messaging', icon: 'envelope', slug: 'platform', view: 'messaging' }] },
        ];
        this.navigation.extensions = [{ slug: 'fleet-ops', title: 'Fleet-Ops', pages: [{ id: 'fleet-ops:routing', title: 'Routing', icon: 'route', slug: 'fleet-ops', view: 'routing' }] }];

        initialize(this.appInstance);
        const scope = settingsScopeOf('console.admin.virtual');

        assert.strictEqual(scope.title, 'System admin');
        assert.strictEqual(scope.heading, 'System admin');
        assert.true(reportsDrafts('console.admin.branding'));
        assert.deepEqual(scope.pages, [
            { id: 'admin:overview', title: 'Overview', icon: 'wave-square', group: null, badge: { count: 2 }, route: 'console.admin.index' },
            {
                id: 'admin:platform:messaging',
                title: 'Messaging',
                icon: 'envelope',
                group: 'Platform',
                badge: null,
                route: 'console.admin.virtual',
                slug: 'platform',
                view: 'messaging',
                query: { tab: null, section: null, query: null },
            },
            {
                id: 'admin:fleet-ops:routing',
                title: 'Routing',
                icon: 'route',
                group: 'Fleet-Ops',
                badge: null,
                route: 'console.admin.virtual',
                slug: 'fleet-ops',
                view: 'routing',
                query: { tab: null, section: null, query: null },
            },
        ]);
        assert.ok(this.lookups.includes('service:admin-navigation'), 'the navigation is read when the pages are');
    });

    test('System admin’s guides follow the page and its tab', function (assert) {
        initialize(this.appInstance);
        const virtual = (slug, view, tab) => ({ name: 'console.admin.virtual', params: { slug }, queryParams: { view, tab } });

        assert.strictEqual(adminDocsFor(virtual('platform', 'storage')), 'platform/system-setup/filesystem');
        assert.strictEqual(adminDocsFor(virtual('platform', 'messaging')), 'platform/system-setup/mail', 'a page’s default guide');
        assert.strictEqual(adminDocsFor(virtual('platform', 'messaging', 'push')), 'platform/system-setup/push-notifications', 'a tab with its own');
        assert.strictEqual(adminDocsFor(virtual('platform', 'messaging', 'sms')), 'platform/system-setup/mail', 'a tab without one');
        assert.strictEqual(
            adminDocsFor({ name: 'console.admin.virtual.index', params: {}, parent: { params: { slug: 'extensions' } }, queryParams: { view: 'extensions', tab: 'registry' } }),
            'platform/extensions/instance-registration',
            'the slug from the parent route'
        );
        assert.strictEqual(adminDocsFor({ name: 'console.admin.virtual' }), null, 'no slug or view');
        assert.strictEqual(adminDocsFor(virtual('platform')), null, 'no view');
        assert.strictEqual(adminDocsFor(virtual('billing', 'plans')), null, 'a page without a guide');
        assert.strictEqual(adminDocsFor({ name: 'console.admin.organizations.details' }), 'platform/identity-and-access/organizations');
        assert.strictEqual(adminDocsFor({ name: 'console.admin.branding' }), 'platform/system-setup/branding');
        assert.strictEqual(adminDocsFor({ name: 'console.admin.index' }), null);
        assert.strictEqual(adminDocsFor(null), null);

        assert.strictEqual(windowDocsFor('console.admin.branding', { name: 'console.admin.branding' }), 'platform/system-setup/branding', 'registered for the admin window');
    });
});
