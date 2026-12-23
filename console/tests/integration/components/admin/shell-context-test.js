import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminShellContextComponent from '@fleetbase/console/components/admin/shell-context';

const GROUPS = [
    { slug: 'people', title: 'People' },
    { slug: 'platform', title: 'Platform' },
    { slug: 'maintenance', title: 'Backups' },
    { slug: 'untitled', title: null },
];

module('Integration | Component | admin/shell-context', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.crumbs = [];
        this.tabUpdates = [];

        class AdminNavigationStub extends Service {
            @tracked currentPage = null;
            @tracked openExtension = null;
            @tracked trail = [];
            groups = GROUPS;
        }
        class ContextBarStub extends Service {
            setCrumbs(crumbs) {
                context.crumbs.push(crumbs);
            }
        }
        class WorkspaceStub extends Service {
            @tracked activeWorkspace = null;
            updateTab(id, changes) {
                context.tabUpdates.push([id, changes]);
                const tab = this.activeWorkspace.activeTab;
                this.activeWorkspace = { activeTab: { ...tab, ...changes } };
            }
        }
        this.owner.register('service:admin-navigation', AdminNavigationStub);
        this.owner.register('service:context-bar', ContextBarStub);
        this.owner.register('service:workspace', WorkspaceStub);
        this.navigation = this.owner.lookup('service:admin-navigation');
        this.workspace = this.owner.lookup('service:workspace');

        this.captured = captureComponent(this.owner, 'admin/shell-context', AdminShellContextComponent);
        this.set('show', true);
        this.build = async () => {
            await render(hbs`{{#if this.show}}<Admin::ShellContext />{{/if}}`);
            return this.captured.instance;
        };
        this.lastCrumbs = () => this.crumbs.at(-1).map(({ label, route, models, query, tabTitle }) => ({ label, route, models, query, tabTitle }));
    });

    test('with no page open it is "Admin", and the tab without a workspace is left alone', async function (assert) {
        const component = await this.build();

        assert.deepEqual(this.lastCrumbs(), [{ label: 'Admin', route: 'console.admin.index', models: undefined, query: undefined, tabTitle: 'System admin' }]);
        assert.strictEqual(component.tab, null);
        assert.deepEqual(this.tabUpdates, []);
    });

    test('a route page in a group names its group; the overview names only itself', async function (assert) {
        this.navigation.currentPage = { id: 'branding', title: 'Branding', group: 'platform', route: 'console.admin.branding' };
        await this.build();

        assert.deepEqual(
            this.lastCrumbs().map(({ label, route }) => [label, route]),
            [
                ['Admin', 'console.admin.index'],
                ['Platform', undefined],
                ['Branding', 'console.admin.branding'],
            ]
        );
        assert.strictEqual(this.crumbs.at(-1)[0].tabTitle, 'Branding', 'the tab is titled by the page');

        this.navigation.currentPage = { id: 'overview', title: 'Overview', group: 'overview' };
        await settled();
        assert.deepEqual(
            this.lastCrumbs().map(({ label, route }) => [label, route]),
            [
                ['Admin', 'console.admin.index'],
                ['Overview', undefined],
            ],
            'a page whose group is not found stands alone'
        );
    });

    test('a panel page links to its view; People, an untitled group and a group named like its page are not repeated', async function (assert) {
        this.navigation.currentPage = { id: 'users', title: 'Users', group: 'people', slug: 'people', view: 'users' };
        await this.build();
        assert.deepEqual(this.lastCrumbs()[1], { label: 'Users', route: 'console.admin.virtual', models: ['people'], query: { view: 'users' }, tabTitle: 'Users' });
        assert.strictEqual(this.lastCrumbs().length, 2);

        this.navigation.currentPage = { id: 'backups', title: 'Backups', group: 'maintenance', slug: 'maintenance', view: 'backups' };
        await settled();
        assert.deepEqual(
            this.lastCrumbs().map(({ label }) => label),
            ['Admin', 'Backups']
        );

        this.navigation.currentPage = { id: 'misc', title: 'Misc', group: 'untitled', slug: 'untitled', view: 'misc' };
        await settled();
        assert.deepEqual(
            this.lastCrumbs().map(({ label }) => label),
            ['Admin', 'Misc']
        );
    });

    test("an extension's page names the extension, and the trail follows", async function (assert) {
        this.navigation.openExtension = { title: 'Fleet-Ops' };
        this.navigation.currentPage = { id: 'navigator', title: 'Navigator app', group: 'platform', slug: 'fleet-ops', view: 'navigator' };
        this.navigation.trail = [{ label: 'Acme', route: 'console.admin.organizations.details', models: ['acme'] }];
        await this.build();

        assert.deepEqual(
            this.lastCrumbs().map(({ label }) => label),
            ['Admin', 'Extensions', 'Fleet-Ops', 'Navigator app', 'Acme'],
            'the group is not named under an extension'
        );
        assert.deepEqual(this.lastCrumbs()[1], { label: 'Extensions', route: 'console.admin.virtual', models: ['extensions'], query: { view: 'extensions' }, tabTitle: 'Navigator app' });
        assert.strictEqual(this.lastCrumbs()[4].tabTitle, 'Navigator app');
    });

    test('the tab on admin is named "System admin" once, and other tabs are left alone', async function (assert) {
        this.workspace.activeWorkspace = { activeTab: { id: 'tab-1', route: 'console.fleet-ops', module: 'Fleet-Ops' } };
        const component = await this.build();
        assert.deepEqual(this.tabUpdates, [], 'a tab not on admin keeps its module');

        this.workspace.activeWorkspace = { activeTab: { id: 'tab-1', route: 'console.admin.index', module: null } };
        await settled();
        assert.deepEqual(this.tabUpdates, [['tab-1', { module: 'System admin' }]]);
        assert.strictEqual(component.tabSignature, 'tab-1:console.admin.index:System admin');

        component.nameModule();
        assert.strictEqual(this.tabUpdates.length, 1, 'a tab already named is left alone');

        this.workspace.activeWorkspace = { activeTab: { id: 'tab-2', module: null } };
        await settled();
        assert.strictEqual(this.tabUpdates.length, 1, 'a tab without a route is left alone');

        this.workspace.activeWorkspace = {};
        assert.strictEqual(component.tab, null, 'a workspace without an active tab has none');
    });

    test('a route change re-syncs; nothing syncs once the component is gone', async function (assert) {
        const component = await this.build();
        const before = this.crumbs.length;

        component.queue();
        await settled();
        assert.strictEqual(this.crumbs.length, before + 1, 'queued syncs run on the next loop');

        this.workspace.activeWorkspace = { activeTab: { id: 'tab-1', route: 'console.admin.index', module: null } };
        component.queue();
        component.queueModule();
        this.set('show', false);
        await settled();
        assert.strictEqual(this.crumbs.length, before + 1, 'a sync queued before teardown does nothing');
        assert.deepEqual(this.tabUpdates, [], 'nor does naming the tab');

        component.sync();
        assert.strictEqual(this.crumbs.length, before + 1);
    });
});
