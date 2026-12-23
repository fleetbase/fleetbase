import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { tracked } from '@glimmer/tracking';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminPagesExtensionsComponent, { extensionName, commandNamespace, extensionHealth } from '@fleetbase/console/components/admin/pages/extensions';

const ago = (minutes) => new Date(Date.now() - minutes * 60 * 1000).toISOString();

const EXTENSIONS = [
    { name: '@fleetbase/fleetops-engine', version: '1.0.0' },
    { name: '@fleetbase/registry-bridge-engine', version: '2.0.0' },
    { name: '@acme/cold-chain-engine' },
    { name: '@acme/zed-engine', version: '0.1.0' },
];

class Controller {
    @tracked tab;
    setTab = (tab) => (this.tab = tab);
}

module('Integration | Component | admin/pages/extensions', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.owner.setupRouter();
        this.captured = captureComponent(this.owner, 'admin/pages/extensions', AdminPagesExtensionsComponent);
        this.controller = new Controller();
        this.application = this.owner.application;
        this.savedExtensions = this.application.extensions;
        this.application.extensions = EXTENSIONS;
        this.trail = [];
        this.opened = [];
        this.pages = [];
        this.registries = null;
        const context = this;
        this.patch = (component) => {
            Object.defineProperty(component, 'adminNavigation', {
                configurable: true,
                value: {
                    get pages() {
                        return context.pages;
                    },
                    setTrail: (crumbs) => context.trail.push(crumbs),
                    open: (page) => context.opened.push(page),
                },
            });
            Object.defineProperty(component, 'registryService', {
                configurable: true,
                value: {
                    get registries() {
                        return context.registries;
                    },
                },
            });
        };
    });

    hooks.afterEach(function () {
        this.application.extensions = this.savedExtensions;
    });

    test('extension names and command namespaces', function (assert) {
        assert.strictEqual(extensionName('@fleetbase/fleetops-engine'), 'Fleet-Ops');
        assert.strictEqual(extensionName('@acme/cold-chain-engine'), 'Cold Chain');
        assert.strictEqual(extensionName(), '');
        assert.strictEqual(commandNamespace('@fleetbase/fleetops-engine'), 'fleetops');
        assert.strictEqual(commandNamespace(), '');
    });

    test('extension health: its own checks and scheduled tasks, the worst tone winning', function (assert) {
        const name = '@fleetbase/fleetops-engine';
        assert.strictEqual(extensionHealth(name), null, 'nothing registered, nothing to report');
        assert.strictEqual(extensionHealth(name, { checks: null, tasks: null }), null);
        assert.strictEqual(extensionHealth(name, { checks: [null, { extension: 'other' }], tasks: [null, { name: 'other:x' }] }), null);

        const okTask = { name: 'fleetops:sync', cron_expression: '* * * * *', last_started_at: ago(0.5), last_finished_at: ago(0.25) };
        assert.deepEqual(extensionHealth(name, { tasks: [okTask] }), { tone: 'ok', label: 'OK', title: '1 scheduled task, all fine' });
        assert.deepEqual(
            extensionHealth(name, {
                checks: [
                    { extension: name, status: 'ok' },
                    { extension: name, status: 'ok' },
                ],
                tasks: [okTask, okTask],
            }),
            {
                tone: 'ok',
                label: 'OK',
                title: '2 checks and 2 scheduled tasks, all fine',
            }
        );
        assert.deepEqual(extensionHealth(name, { checks: [{ extension: name, status: 'ok' }] }).title, '1 check, all fine');

        const warn = { extension: name, status: 'warning', title: 'Routing', summary: 'slow' };
        const unknown = { extension: name, status: 'unknown', title: 'Geo', summary: 'no answer' };
        assert.deepEqual(extensionHealth(name, { checks: [warn] }), { tone: 'warn', label: '1 warning', title: 'Routing: slow' });
        assert.deepEqual(extensionHealth(name, { checks: [warn, unknown] }).label, '2 warnings');

        const stale = { name: 'fleetops:stale', cron_expression: '* * * * *', last_started_at: ago(60), last_finished_at: ago(59) };
        assert.deepEqual(extensionHealth(name, { tasks: [stale] }), { tone: 'warn', label: '1 stale', title: 'fleetops:stale: stale' });

        const failed = { name: 'fleetops:fail', cron_expression: '* * * * *', last_started_at: ago(1), last_failed_at: ago(0.5) };
        const critical = { extension: name, status: 'critical', title: 'Queue', summary: 'down' };
        assert.deepEqual(extensionHealth(name, { checks: [critical, warn], tasks: [failed, stale] }), {
            tone: 'crit',
            label: '1 critical · 1 failing · 1 stale · 1 warning',
            title: 'Queue: down\nRouting: slow\nfleetops:fail: failed\nfleetops:stale: stale',
        });
        assert.strictEqual(extensionHealth(name, { tasks: [failed] }).tone, 'crit');
    });

    test('it lists installed extensions with their admin pages, sections and health', async function (assert) {
        const stubs = stubAdminServices(this.owner, { health: true });
        stubs.routes['get admin/health'] = { checks: [{ extension: '@fleetbase/fleetops-engine', status: 'critical', title: 'Queue', summary: 'down' }] };
        stubs.routes['get schedule-monitor/tasks'] = { tasks: [] };
        stubs.routes['get registry-extensions/config'] = null;
        await render(hbs`<Admin::Pages::Extensions @controller={{this.controller}} />`);
        const component = this.captured.instance;

        assert.deepEqual(stubs.requests.find((request) => request.path === 'registry-extensions/config').options, { namespace: '~registry/v1' });
        assert.deepEqual(component.health, { checks: [{ extension: '@fleetbase/fleetops-engine', status: 'critical', title: 'Queue', summary: 'down' }], tasks: [] });
        assert.dom('[data-test-admin-extension-health="@fleetbase/fleetops-engine"]').containsText('1 critical');
        assert.deepEqual(component.tabs, [
            { id: 'installed', label: 'Installed', count: 4 },
            { id: 'registry', label: 'Registry connection' },
        ]);

        this.patch(component);
        this.pages = [
            { id: 'navigator', title: 'Navigator app', group: 'platform', item: { component: '#extension-component:@fleetbase/fleetops-engine:navigator' } },
            { id: 'fleet', title: 'Fleet settings', groupTitle: 'Fleet-Ops', group: 'fleet-ops', item: { component: { engine: '@fleetbase/fleetops-engine' } } },
            { id: 'bare', title: 'Bare', group: 'x' },
            { id: 'other', title: 'Other', group: 'platform', item: { component: 'admin/pages/other' } },
            { id: 'maps', view: 'maps-and-routing', title: 'Maps and routing', group: 'platform' },
        ];
        this.registries = new Map([
            ['console:admin:platform:maps-and-routing', { components: [{ engine: '@fleetbase/fleetops-engine', name: 'Routing' }] }],
            ['console:admin:organization:tabs', { components: [{ engine: '@fleetbase/fleetops-engine', path: 'org/tab' }] }],
            ['console:admin:dashboard', { components: [{ engine: '@fleetbase/fleetops-engine' }, null] }],
            ['console:admin:security:unknown-page', { components: [{ engine: '@fleetbase/fleetops-engine', name: 'Sec' }] }],
            ['console:admin', { components: ['#extension-component:@fleetbase/fleetops-engine:x'] }],
            ['console:admin-odd', { components: [{ engine: '@fleetbase/fleetops-engine', name: 'Odd' }] }],
            ['fleet-ops:component:admin:panel', {}],
            ['fleet-ops:component:order:details', { components: [{ engine: '@fleetbase/fleetops-engine' }] }],
            ['console:admin:extensions:registry', { components: [{ engine: '@acme/cold-chain-engine', name: 'Cold' }] }],
            ['console:admin:billing:plans', { components: [{ engine: '@acme/cold-chain-engine', name: 'Plans' }] }],
            ['console:admin:people', { components: [{ engine: '@acme/cold-chain-engine', name: 'People panel' }] }],
        ]);

        const [fleetops, cold, bridge, zed] = component.rows;
        assert.deepEqual([fleetops.title, cold.title, bridge.title, zed.title], ['Fleet-Ops', 'Cold Chain', 'Registry Bridge', 'Zed'], 'most in admin first, then by name');
        assert.deepEqual(
            cold.sections.map((section) => section.label),
            ['Extensions › registry', 'billing › plans', 'People']
        );
        assert.deepEqual(
            fleetops.pages.map((page) => page.path),
            ['Platform › Navigator app', 'Fleet-Ops › Fleet settings']
        );
        assert.deepEqual(
            fleetops.sections.map((section) => [section.label, section.name]),
            [
                ['Platform › Maps and routing', 'Routing'],
                ['Organization sheet › tabs', 'org/tab'],
                ['Overview', null],
                ['Security › unknown-page', 'Sec'],
                ['console:admin', null],
                ['console:admin-odd', 'Odd'],
            ]
        );
        assert.strictEqual(fleetops.summary, 'Navigator app, Fleet settings · 6 sections in core pages');
        assert.strictEqual(cold.summary, '3 sections in core pages');
        assert.strictEqual(zed.summary, 'Nothing in admin');
        assert.deepEqual([bridge.summary, bridge.version, bridge.health], ['Nothing in admin', '2.0.0', null]);
        assert.strictEqual(cold.version, '—');

        component.open(fleetops);
        assert.strictEqual(component.selected.name, '@fleetbase/fleetops-engine');
        assert.deepEqual(this.trail.at(-1), [{ label: 'Fleet-Ops' }]);
        component.openPage(fleetops.pages[0]);
        assert.strictEqual(component.selected, null);
        assert.deepEqual(this.trail.at(-1), []);
        assert.strictEqual(this.opened[0].id, 'navigator');

        this.registries = new Map([['console:admin:people', { components: [{ engine: '@acme/cold-chain-engine', name: 'People panel' }] }]]);
        assert.strictEqual(component.rows.find((row) => row.title === 'Cold Chain').summary, '1 section in core pages');

        this.registries = null;
        assert.deepEqual(component.rows[0].sections, [], 'no registries, no sections');
    });

    test('a row opens the extension sheet and closing clears the trail', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get schedule-monitor/tasks'] = [{ name: 'fleetops:sync' }];
        await render(hbs`<Admin::Pages::Extensions @controller={{this.controller}} />`);
        const component = this.captured.instance;
        const navigation = this.owner.lookup('service:admin-navigation');

        assert.strictEqual(stubs.requests.filter((request) => request.path === 'admin/health').length, 0, 'no health capability, no health checks');
        assert.deepEqual(component.health.tasks, [{ name: 'fleetops:sync' }], 'a bare list of tasks');

        await click('[data-test-admin-extension-row="@fleetbase/fleetops-engine"] td:nth-child(2)');
        assert.strictEqual(component.selectedName, '@fleetbase/fleetops-engine');
        assert.dom('[data-test-admin-extension-row="@fleetbase/fleetops-engine"]').hasClass('is-selected');
        assert.deepEqual(navigation.trail, [{ label: 'Fleet-Ops' }]);
        component.close();
        assert.deepEqual(navigation.trail, []);

        stubs.routes['get schedule-monitor/tasks'] = new Error('x');
        await component.loadHealth.perform();
        assert.deepEqual(component.health, { checks: [], tasks: [] });
        stubs.routes['get schedule-monitor/tasks'] = {};
        await component.loadHealth.perform();
        assert.deepEqual(component.health.tasks, []);
    });

    test('capabilities still loading are waited for', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.capabilities.loaded = false;
        stubs.routes['get admin/capabilities'] = { capabilities: { health: true } };
        stubs.routes['get admin/health'] = new Error('x');
        await render(hbs`<Admin::Pages::Extensions @controller={{this.controller}} />`);
        await this.captured.instance.loadHealth.last;

        assert.true(stubs.requests.some((request) => request.path === 'admin/capabilities'));
        assert.true(stubs.requests.some((request) => request.path === 'admin/health'));
        assert.deepEqual(this.captured.instance.health.checks, [], 'a failed report has no checks');
    });

    test('the registry callout says whether this instance is linked', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get registry-extensions/config'] = { instance: { registered: false }, auto_register: { enabled: true } };
        await render(hbs`<Admin::Pages::Extensions @controller={{this.controller}} />`);
        const component = this.captured.instance;

        assert.deepEqual(component.registryCallout, {
            tone: 'warn',
            icon: 'link-slash',
            text: 'Registry not linked · register this instance to install from the registry · auto-registration on',
            action: 'Set up',
        });
        await click('[data-test-admin-registry-callout-action]');
        assert.strictEqual(this.controller.tab, 'registry');
        assert.dom('[data-test-admin-sections="console:admin:extensions:registry"]').exists();

        component.registry = {};
        assert.strictEqual(component.registryCallout.text, 'Registry not linked · register this instance to install from the registry · auto-registration off');

        component.registry = { instance: { registered: true, id: 'inst_1', registered_at: '2026-12-02T12:00:00Z', linked: false, owner_status: 'pending' } };
        assert.deepEqual(component.registryCallout, {
            tone: 'warn',
            icon: 'user-clock',
            text: 'Registry linked · instance inst_1 registered 2 Dec · owner confirmation sent · auto-registration off',
            action: 'Confirm owner',
        });
        component.registry = { instance: { registered: true, id: 'inst_1', linked: false } };
        assert.strictEqual(component.registryCallout.text, 'Registry linked · instance inst_1 · no owner confirmed · auto-registration off');
        component.registry = { instance: { registered: true, id: 'inst_1', linked: true }, auto_register: { enabled: false } };
        assert.deepEqual(component.registryCallout, { tone: 'ok', icon: 'check', text: 'Registry linked · instance inst_1 · owner confirmed · auto-registration off', action: null });

        stubs.routes['get registry-extensions/config'] = new Error('x');
        await component.loadRegistry.perform();
        assert.strictEqual(component.registryCallout, null);
    });

    test('without the registry bridge or any extensions', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        this.application.extensions = undefined;
        await render(hbs`<Admin::Pages::Extensions @controller={{this.controller}} />`);
        assert.strictEqual(stubs.requests.filter((request) => request.path === 'registry-extensions/config').length, 0);
        assert.deepEqual(this.captured.instance.installed, []);
        assert.deepEqual(this.captured.instance.rows, []);
    });
});
