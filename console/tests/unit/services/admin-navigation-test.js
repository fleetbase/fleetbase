import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import { CORE_GROUPS, CORE_PANEL_PAGES } from '@fleetbase/console/services/admin-navigation';

const BILLING = { title: 'Billing', slug: 'billing', group: true, items: [{ title: 'Plans', view: 'plans', icon: 'tags', priority: 10 }] };
const NAVIGATOR = {
    title: 'Fleet-Ops',
    slug: 'fleet-ops',
    icon: 'route',
    items: [
        { title: 'Routing', view: 'routing', description: 'Route optimization', priority: 20, settings: [{ label: 'Engine', icon: 'gear' }] },
        { title: 'Navigator app', view: 'navigator', tags: ['driver app'], kind: 'page', extension: 'fleet-ops', iconPrefix: 'fab', priority: 10 },
        { title: 'Hidden', view: 'hidden', visible: false },
        null,
    ],
};

module('Unit | Service | admin-navigation', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        const self = this;
        this.registered = [];
        this.transitions = [];
        // Both are built at boot, before a test can register its own: their members are replaced instead.
        this.menu = this.owner.lookup('service:universe/menu-service');
        Object.defineProperty(this.menu, 'adminMenuPanels', { configurable: true, writable: true, value: undefined });
        Object.defineProperty(this.menu, 'registerAdminMenuPanel', {
            configurable: true,
            value: (title, items, options) => self.registered.push({ title, items, options }),
        });
        this.router = this.owner.lookup('service:router');
        Object.defineProperty(this.router, 'currentRouteName', { configurable: true, writable: true, value: null });
        Object.defineProperty(this.router, 'currentRoute', { configurable: true, writable: true, value: null });
        Object.defineProperty(this.router, 'transitionTo', {
            configurable: true,
            value: (...args) => {
                self.transitions.push(args);
                return 'transition';
            },
        });
        this.service = this.owner.lookup('service:admin-navigation');
        this.at = (name, slug, view) => {
            this.router.currentRouteName = name;
            this.router.currentRoute = slug ? { params: { slug }, queryParams: { view } } : null;
        };
    });

    test('without registered panels the rail has the core route pages only', function (assert) {
        assert.deepEqual(this.service.panels, []);
        assert.deepEqual(
            this.service.groups.map((group) => [group.slug, group.pages.map((page) => page.id)]),
            [
                ['overview', ['overview']],
                ['people', ['organizations']],
                ['platform', ['branding']],
                ['maintenance', ['jobs-and-schedule']],
            ]
        );
        assert.deepEqual(this.service.extensions, []);
        assert.strictEqual(this.service.openExtension, null);
        assert.strictEqual(this.service.currentPage, null);
        assert.deepEqual(this.service.trail, []);
        assert.deepEqual(this.service.badges, {});
    });

    test('registerCorePages registers each core group’s panel pages once', function (assert) {
        this.service.registerCorePages();
        this.service.registerCorePages();

        assert.deepEqual(
            this.registered.map(({ title, options }) => [title, options]),
            Object.keys(CORE_PANEL_PAGES).map((slug) => {
                const group = CORE_GROUPS.find((candidate) => candidate.slug === slug);
                return [group.title, { slug, priority: group.priority }];
            })
        );
        const users = this.registered[0].items[0];
        assert.strictEqual(users.component, 'admin/pages/users');
        assert.true(users.ownsPage);
        assert.true(users.core);
    });

    test('panels: core slugs join their group, a group of its own is placed by priority, the rest list under Extensions', function (assert) {
        this.menu.adminMenuPanels = [
            { title: 'Security', slug: 'security', items: [{ title: 'Sign-in', view: 'sign-in', priority: 10 }] },
            {
                title: 'Platform',
                slug: 'platform',
                items: [
                    { title: 'Messaging', view: 'messaging', priority: 20 },
                    { title: 'Push', view: 'push', priority: 20 },
                    { title: 'Late', view: 'late' },
                ],
            },
            BILLING,
            { title: 'Reports', slug: 'reports', group: true, priority: 65, items: [] },
            { title: 'Overview again', slug: 'overview', group: true, items: [] },
            NAVIGATOR,
            null,
            { title: 'No slug' },
        ];

        const groups = this.service.groups;
        assert.deepEqual(
            groups.map((group) => [group.slug, group.priority, group.isCore]),
            [
                ['overview', 0, true],
                ['people', 20, true],
                ['security', 30, true],
                ['platform', 40, true],
                ['billing', 50, false],
                ['maintenance', 70, true],
            ],
            'a group without a priority sits at 50; an empty one is left out; a group may not take a core slug'
        );
        assert.deepEqual(
            groups.find((group) => group.slug === 'platform').pages.map((page) => [page.id, page.priority]),
            [
                ['branding', 10],
                ['platform:messaging', 20],
                ['platform:push', 20],
                ['platform:late', 50],
            ],
            'route pages and panel pages ordered together, those of one priority as registered'
        );

        assert.deepEqual(
            this.service.extensionPanels.map((panel) => panel.slug),
            ['fleet-ops']
        );
        const [extension] = this.service.extensions;
        assert.deepEqual([extension.slug, extension.title, extension.icon], ['fleet-ops', 'Fleet-Ops', 'route']);
        const [navigator, routing] = extension.pages;
        assert.deepEqual(
            extension.pages.map((page) => page.view),
            ['navigator', 'routing'],
            'hidden and empty items are left out'
        );
        assert.deepEqual(
            { ...navigator, item: undefined },
            {
                id: 'fleet-ops:navigator',
                group: 'fleet-ops',
                slug: 'fleet-ops',
                view: 'navigator',
                title: 'Navigator app',
                description: undefined,
                icon: 'circle',
                iconPrefix: 'fab',
                priority: 10,
                kind: 'page',
                keywords: ['Navigator app', 'driver app'],
                settings: [],
                extension: 'fleet-ops',
                isActive: false,
                badge: null,
                item: undefined,
            }
        );
        assert.deepEqual([routing.kind, routing.extension, routing.keywords], ['settings', null, ['Routing', 'Route optimization']]);

        const pages = this.service.pages;
        assert.strictEqual(pages.find((page) => page.id === 'overview').groupTitle, 'Overview', 'a group without a title takes the page’s');
        assert.strictEqual(pages.find((page) => page.id === 'platform:messaging').groupTitle, 'Platform');
        assert.strictEqual(pages.find((page) => page.id === 'fleet-ops:routing').groupTitle, 'Fleet-Ops');
    });

    test('what is active follows the router, and badges by page id or view', function (assert) {
        this.menu.adminMenuPanels = [NAVIGATOR, { title: 'Platform', slug: 'platform', items: [{ title: 'Messaging', view: 'messaging' }] }];
        this.service.setBadge('organizations', { count: 3 });
        this.service.setBadge('fleet-ops:navigator', { count: 1 });
        this.service.setBadge('messaging', { count: '!' });

        this.at('console.admin.index');
        assert.strictEqual(this.service.currentPage.id, 'overview');
        assert.strictEqual(this.service.openExtension, null, 'not on an extension');

        this.at('console.admin.organizations.details');
        assert.strictEqual(this.service.currentPage.id, 'organizations', 'a page’s child routes keep it active');
        assert.deepEqual(this.service.currentPage.badge, { count: 3 });
        assert.notOk(this.service.pages.find((page) => page.id === 'overview').isActive, 'Overview is active on its index only');

        this.at('console.admin.virtual', 'fleet-ops', 'routing');
        assert.strictEqual(this.service.currentPage.id, 'fleet-ops:routing');
        assert.strictEqual(this.service.openExtension.slug, 'fleet-ops');
        const navigator = this.service.pages.find((page) => page.id === 'fleet-ops:navigator');
        assert.false(navigator.isActive, 'same extension, another view');
        assert.deepEqual(navigator.badge, { count: 1 });
        assert.deepEqual(this.service.pages.find((page) => page.id === 'platform:messaging').badge, { count: '!' });

        this.at('console.admin.virtual', 'fleet-ops');
        assert.strictEqual(this.service.openExtension.slug, 'fleet-ops', 'an extension opened without a view');
        assert.strictEqual(this.service.currentPage, null, 'shows none of its pages yet');

        this.at('console.admin.virtual', 'platform', 'messaging');
        assert.strictEqual(this.service.currentPage.id, 'platform:messaging');
        assert.strictEqual(this.service.openExtension, null, 'a core group is no extension');

        this.router.currentRouteName = 'console.admin.virtual';
        this.router.currentRoute = null;
        assert.strictEqual(this.service.openExtension, null, 'no route params yet');
        assert.strictEqual(this.service.currentPage, null);

        this.router.currentRouteName = undefined;
        assert.strictEqual(this.service.currentPage, null);
    });

    test('search: nothing for an empty query, then pages and settings with their path', function (assert) {
        this.menu.adminMenuPanels = [
            NAVIGATOR,
            {
                title: 'Platform',
                slug: 'platform',
                items: [{ title: 'Messaging', view: 'messaging', settings: [{ label: 'Mail driver', section: 'Email', keywords: ['smtp'] }, { label: 'Sender' }] }],
            },
            { slug: 'untitled', items: [{ title: 'Orphan page', view: 'orphan', keywords: [42, 'lonely'] }] },
        ];

        assert.deepEqual(this.service.search(null), []);
        assert.deepEqual(this.service.search('   '), []);

        const overview = this.service.search('dashboard');
        assert.deepEqual(
            overview.map(({ kind, label, path }) => [kind, label, path]),
            [['page', 'Overview', 'System admin']],
            'a page that is its own group reads under System admin'
        );

        const smtp = this.service.search('SMTP');
        assert.deepEqual(
            smtp.map(({ kind, label, path, section, icon }) => [kind, label, path, section, icon]),
            [['setting', 'Mail driver', 'Platform › Messaging › Email', 'Email', 'circle']]
        );

        assert.deepEqual(
            this.service.search('sender').map(({ path }) => path),
            ['Platform › Messaging'],
            'a setting without a section'
        );

        const engine = this.service.search('engine');
        assert.deepEqual(
            engine.map(({ kind, label, path, icon }) => [kind, label, path, icon]),
            [['setting', 'Engine', 'Fleet-Ops › Routing', 'gear']],
            'a setting’s own icon'
        );

        assert.deepEqual(
            this.service.search('lonely').map(({ label, path }) => [label, path]),
            [['Orphan page', 'System admin']],
            'a page whose extension has no title'
        );
        assert.deepEqual(
            this.service.search('orphan').map(({ path }) => path),
            ['System admin']
        );

        this.menu.adminMenuPanels = [{ title: 'Many', slug: 'many', items: Array.from({ length: 30 }, (_, index) => ({ title: `Thing ${index}`, view: `thing-${index}` })) }];
        assert.strictEqual(this.service.search('thing').length, 24, 'at most 24 results');
    });

    test('open goes to a route page, or to a panel page on the virtual route', function (assert) {
        assert.strictEqual(this.service.open(null), undefined);
        assert.strictEqual(this.service.open({ route: 'console.admin.branding' }), 'transition');
        this.service.open({ slug: 'fleet-ops', view: 'routing' });
        this.service.open({ slug: 'platform', view: 'messaging' }, { section: 'Email' });

        assert.deepEqual(this.transitions, [
            ['console.admin.branding'],
            ['console.admin.virtual', 'fleet-ops', { queryParams: { view: 'routing' } }],
            ['console.admin.virtual', 'platform', { queryParams: { view: 'messaging', section: 'Email' } }],
        ]);
    });

    test('setTrail keeps the crumbs, and none for nothing', function (assert) {
        this.service.setTrail([{ label: 'Acme' }]);
        assert.deepEqual(this.service.trail, [{ label: 'Acme' }]);
        this.service.setTrail(null);
        assert.deepEqual(this.service.trail, []);
    });
});
