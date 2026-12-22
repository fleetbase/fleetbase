import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import Service from '@ember/service';

/**
 * The classic layout's Navigator for System admin: the `admin-navigation` service's
 * groups (SH1), each untitled group's pages at the root and each titled one as a branch.
 */
module('Unit | Controller | console/admin', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.opened = [];
        this.groups = [];

        this.owner.register(
            'service:admin-navigation',
            class extends Service {
                get groups() {
                    return context.groups;
                }
                open(page) {
                    context.opened.push(page);
                }
            }
        );
        this.controller = () => this.owner.lookup('controller:console/admin');
    });

    test('it exists', function (assert) {
        assert.ok(this.controller());
    });

    test('an untitled group lists its pages at the root, a titled one as a branch', function (assert) {
        this.groups = [
            {
                slug: 'overview',
                title: null,
                pages: [{ id: 'overview', title: 'Overview', description: 'Health', icon: 'wave-square', route: 'console.admin.index', keywords: ['dashboard'] }],
            },
            {
                slug: 'people',
                title: 'People',
                pages: [
                    { id: 'organizations', title: 'Organizations', icon: 'building', route: 'console.admin.organizations', keywords: ['tenants'] },
                    { id: 'people:users', title: 'Users', icon: 'users', slug: 'people', view: 'users', keywords: ['accounts'] },
                ],
            },
        ];

        const [overview, people] = this.controller().navigationItems;

        assert.deepEqual(overview, {
            id: 'overview',
            label: 'Overview',
            description: 'Health',
            icon: 'wave-square',
            iconPrefix: undefined,
            keywords: ['dashboard'],
            route: 'console.admin.index',
        });
        assert.strictEqual(people.id, 'admin-group:people');
        assert.strictEqual(people.label, 'People');
        assert.strictEqual(people.icon, 'building', "a branch takes its first page's icon");
        assert.deepEqual(people.keywords, ['People', 'tenants', 'accounts'], "a branch is found by its title and its pages' keywords");
        assert.deepEqual(
            people.children.map((item) => item.label),
            ['Organizations', 'Users']
        );
        assert.strictEqual(people.children[0].route, 'console.admin.organizations');
    });

    test('a panel page opens through the admin navigation and is active as it says', function (assert) {
        const page = { id: 'security:sign-in', title: 'Sign-in and 2FA', icon: 'lock', iconPrefix: 'fas', slug: 'security', view: 'sign-in', isActive: false };
        this.groups = [{ slug: 'security', title: 'Security', pages: [page] }];

        const [item] = this.controller().navigationItems[0].children;

        assert.notOk(item.route, 'no route of its own');
        assert.strictEqual(item.iconPrefix, 'fas');
        assert.deepEqual(item.keywords, [], 'a page without keywords has none');
        assert.false(item.activeWhen());
        page.isActive = true;
        assert.true(item.activeWhen(), 'read when asked, not when the item was built');

        item.onClick();
        assert.deepEqual(this.opened, [page]);
    });

    test('a group whose pages are gone is a folder', function (assert) {
        this.groups = [{ slug: 'empty', title: 'Empty', pages: [] }];

        const [group] = this.controller().navigationItems;

        assert.strictEqual(group.icon, 'folder');
        assert.deepEqual(group.keywords, ['Empty']);
        assert.deepEqual(group.children, []);
    });
});

/**
 * Against the real `admin-navigation` service: the core groups and their route pages,
 * with an extension's group beside them.
 */
module('Unit | Controller | console/admin | core groups', function (hooks) {
    setupTest(hooks);

    test('the core route pages head their groups, and an extension group joins them by priority', function (assert) {
        Object.defineProperty(this.owner.lookup('service:universe/menu-service'), 'adminMenuPanels', {
            configurable: true,
            value: [{ title: 'Billing', slug: 'billing', group: true, priority: 45, items: [{ title: 'Plans', view: 'plans', icon: 'tags' }] }],
        });

        const items = this.owner.lookup('controller:console/admin').navigationItems;

        assert.deepEqual(
            items.map((item) => item.label),
            ['Overview', 'People', 'Platform', 'Billing', 'Maintenance']
        );
        const routes = items.flatMap((item) => [item.route, ...(item.children ?? []).map((child) => child.route)]).filter(Boolean);
        assert.deepEqual(routes, ['console.admin.index', 'console.admin.organizations', 'console.admin.branding', 'console.admin.schedule-monitor']);

        const plans = items.find((item) => item.label === 'Billing').children[0];
        assert.strictEqual(plans.id, 'billing:plans');
        assert.strictEqual(typeof plans.onClick, 'function', 'an extension page opens through the virtual route');
    });
});
