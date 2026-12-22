import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { tracked } from '@glimmer/tracking';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminPagesApiAccessComponent from '@fleetbase/console/components/admin/pages/api-access';

const APPS = [
    { id: 'app1234567890abc', name: 'Portal', created_at: '2026-11-04T10:00:00Z', redirect_uris: ['https://portal.test/callback'], allowed_scopes: ['profile', 'email'] },
    { id: 'app2', name: 'Old', disabled_at: '2026-12-01T00:00:00Z', redirect_uris: ['not a url'] },
    { id: 'app3', name: 'Bare' },
];

class Controller {
    @tracked tab;
    setTab = (tab) => (this.tab = tab);
}

module('Integration | Component | admin/pages/api-access', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/pages/api-access', AdminPagesApiAccessComponent);
        this.controller = new Controller();
        this.navigation = this.owner.lookup('service:admin-navigation');
    });

    test('SA2 shows the cards; SA3 lists the apps by view', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get oauth-server/apps'] = { apps: APPS, scopes: ['profile', 'email'] };
        await render(hbs`<Admin::Pages::ApiAccess @controller={{this.controller}} />`);

        const component = this.captured.instance;
        assert.deepEqual(
            [component.sheetTab, component.editingScopes, component.editingDetails, component.newUri, component.addingUri, component.savedForm, component.activity],
            ['settings', false, false, '', false, null, []],
            'nothing is open or being edited yet'
        );
        assert.false(component.isAppsView);
        assert.strictEqual(component.title, 'API access');
        assert.strictEqual(component.description, 'The platform token and apps that sign in with Fleetbase');
        assert.dom('[data-test-admin-api-access]').exists();

        this.controller.tab = 'apps';
        await settled();
        assert.strictEqual(component.title, 'Apps that sign in with Fleetbase');
        assert.strictEqual(component.description, '“Continue with Fleetbase” for other products');
        assert.deepEqual(
            component.rows.map((row) => [row.id, row.isActive, row.created, row.createdLong, row.redirectHost, row.clientId]),
            [
                ['app1234567890abc', true, '4 Nov', '4 Nov 2026', 'portal.test', 'app1234567…'],
                ['app2', false, '—', '—', 'not a url', 'app2…'],
                ['app3', true, '—', '—', '—', 'app3…'],
            ]
        );
        assert.deepEqual(
            component.views.map((view) => view.count),
            [3, 2, 1]
        );
        assert.dom('[data-test-api-access-app-row]').exists({ count: 3 });

        component.setView('active');
        assert.deepEqual(
            component.visibleRows.map((row) => row.id),
            ['app1234567890abc', 'app3']
        );
        component.setView('disabled');
        assert.deepEqual(
            component.visibleRows.map((row) => row.id),
            ['app2']
        );
        component.setView('all');
        assert.strictEqual(component.visibleRows.length, 3);
    });

    test('a row opens its sheet: redirect URIs, scopes, dirty state and revert', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get oauth-server/apps'] = { apps: APPS, scopes: ['profile', 'email'] };
        this.controller.tab = 'apps';
        await render(hbs`<Admin::Pages::ApiAccess @controller={{this.controller}} />`);
        const component = this.captured.instance;

        assert.strictEqual(component.selected, null);
        assert.false(component.isDirty, 'nothing open, nothing dirty');
        await click('[data-test-api-access-app-row="app1234567890abc"] td:nth-child(2)');
        assert.strictEqual(component.selected.id, 'app1234567890abc');
        assert.dom('[data-test-api-access-sheet]').exists();
        assert.deepEqual(this.navigation.trail, [{ label: 'Portal' }]);
        assert.deepEqual(component.uris, ['https://portal.test/callback']);
        assert.strictEqual(component.scopeLabel, 'profile, email');
        assert.false(component.isDirty);

        component.setNewUri({ target: { value: ' https://portal.test/other ' } });
        component.addUri({ preventDefault() {} });
        assert.deepEqual(component.uris, ['https://portal.test/callback', 'https://portal.test/other']);
        assert.strictEqual(component.newUri, '');
        assert.true(component.isDirty);

        component.setNewUri({ target: { value: 'https://portal.test/other' } });
        component.addUri();
        assert.strictEqual(component.uris.length, 2, 'a URI already listed is not added twice');
        component.setNewUri({ target: { value: '   ' } });
        component.addUri();
        assert.strictEqual(component.uris.length, 2, 'a blank URI is not added');

        component.removeUri('https://portal.test/callback');
        assert.deepEqual(component.uris, ['https://portal.test/other']);

        component.toggleAddingUri();
        component.toggleEditingScopes();
        component.toggleEditingDetails();
        assert.deepEqual([component.addingUri, component.editingScopes, component.editingDetails], [true, true, true]);
        await settled();

        component.revert();
        assert.deepEqual(component.uris, ['https://portal.test/callback'], 'revert reopens the saved app');
        assert.deepEqual([component.addingUri, component.editingScopes, component.editingDetails], [false, false, false]);

        component.form = { ...component.form, allowed_scopes: [] };
        assert.strictEqual(component.scopeLabel, 'None');

        component.closeSheet();
        assert.strictEqual(component.selected, null);
        assert.strictEqual(component.form, null);
        assert.deepEqual(this.navigation.trail, []);
        assert.strictEqual(component.scopeLabel, 'None');
        assert.deepEqual(component.uris, []);
        component.revert();
        assert.strictEqual(component.selected, null, 'nothing open, nothing to revert');
    });

    test('open from the cards switches to the apps table; opening hides a revealed secret', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get oauth-server/apps'] = { apps: APPS };
        await render(hbs`<Admin::Pages::ApiAccess @controller={{this.controller}} />`);
        const component = this.captured.instance;

        component.revealedSecret = { app: { id: 'app2' }, secret: 's3cret' };
        component.open(component.rows[1]);
        assert.strictEqual(this.controller.tab, 'apps');
        assert.strictEqual(component.revealedSecret, null, 'opening an app hides any secret: it is shown once, right after saving');
    });

    test('without a controller, open and new still work', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get oauth-server/apps'] = { apps: APPS };
        await render(hbs`<Admin::Pages::ApiAccess />`);
        const component = this.captured.instance;

        assert.false(component.isAppsView);
        component.open(component.rows[0]);
        assert.strictEqual(component.selectedId, 'app1234567890abc');
        component.startNew();
        assert.true(component.creating);
    });

    test('a new app is registered and opened with its secret shown once', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get oauth-server/apps'] = { apps: APPS };
        this.controller.tab = 'apps';
        await render(hbs`<Admin::Pages::ApiAccess @controller={{this.controller}} />`);
        const component = this.captured.instance;

        component.select(component.rows[0]);
        await click('[data-test-api-access-new-app]');
        assert.true(component.creating);
        assert.strictEqual(component.selectedId, null);
        assert.strictEqual(component.savedForm, null);
        assert.false(component.isDirty, 'a new form is never dirty');
        assert.deepEqual(this.navigation.trail, [{ label: 'New app' }]);

        component.setField('name', 'Fresh');
        stubs.routes['post oauth-server/apps'] = { app: { id: 'app4' }, client_secret: 'shh' };
        stubs.routes['get oauth-server/apps'] = { apps: [...APPS, { id: 'app4', name: 'Fresh' }] };
        await component.saveApp.perform();
        assert.deepEqual(stubs.notifications.success, ['App registered.']);
        assert.strictEqual(component.selectedId, 'app4');
        assert.false(component.creating);
        assert.deepEqual(component.revealedSecret, { app: { id: 'app4' }, secret: 'shh' });

        component.startNew();
        stubs.routes['post oauth-server/apps'] = { app: { id: 'missing' }, client_secret: 'x' };
        await component.saveApp.perform();
        assert.true(component.creating, 'an app that does not come back in the list stays as the form');
        assert.deepEqual(component.revealedSecret, { app: { id: 'missing' }, secret: 'x' });

        component.startNew();
        stubs.routes['post oauth-server/apps'] = {};
        await component.saveApp.perform();
        assert.deepEqual(component.revealedSecret, { app: undefined, secret: undefined });

        stubs.routes['post oauth-server/apps'] = new Error('invalid');
        await component.saveApp.perform();
        assert.deepEqual(stubs.notifications.serverError, ['invalid']);
    });

    test('an open app is updated and stays open', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get oauth-server/apps'] = { apps: APPS };
        this.controller.tab = 'apps';
        await render(hbs`<Admin::Pages::ApiAccess @controller={{this.controller}} />`);
        const component = this.captured.instance;

        component.select(component.rows[0]);
        component.setField('name', 'Portal 2');
        stubs.routes['get oauth-server/apps'] = { apps: [{ ...APPS[0], name: 'Portal 2' }, APPS[1]] };
        await component.saveApp.perform();
        assert.strictEqual(stubs.requests.find((request) => request.method === 'put').path, 'oauth-server/apps/app1234567890abc');
        assert.deepEqual(stubs.notifications.success, ['App updated.']);
        assert.strictEqual(component.form.name, 'Portal 2');
        assert.false(component.isDirty, 'the saved values are the new baseline');

        component.select(component.rows[1]);
        stubs.routes['get oauth-server/apps'] = { apps: [APPS[0]] };
        await component.saveApp.perform();
        assert.strictEqual(component.selected, null, 'an app gone from the list leaves nothing open');
    });

    test('the grants and activity tabs load once, and copy puts a value on the clipboard', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get oauth-server/apps'] = { apps: APPS };
        stubs.routes['get oauth-server/apps/app1234567890abc/grants'] = { grants: [{ id: 'g1' }] };
        this.controller.tab = 'apps';
        await render(hbs`<Admin::Pages::ApiAccess @controller={{this.controller}} />`);
        const component = this.captured.instance;

        component.setSheetTab('grants');
        assert.strictEqual(stubs.requests.filter((request) => request.path.endsWith('/grants')).length, 0, 'no app open, no grants');

        component.select(component.rows[0]);
        component.setSheetTab('grants');
        await settled();
        assert.deepEqual(component.grants, [{ id: 'g1' }]);
        component.setSheetTab('grants');
        await settled();
        assert.strictEqual(stubs.requests.filter((request) => request.path.endsWith('/grants')).length, 1, 'the same app is not asked twice');

        component.setSheetTab('activity');
        assert.false(component.hasActivity);
        assert.strictEqual(stubs.requests.filter((request) => request.path === 'admin/audit-logs').length, 0, 'no audit log, no activity');

        stubs.capabilities.capabilities = { audit_log: true };
        stubs.routes['get admin/audit-logs'] = { audit_logs: [{ id: 1, created_at: '2026-12-02T03:28:00' }, { id: 2 }] };
        component.setSheetTab('activity');
        await settled();
        assert.deepEqual(stubs.requests.at(-1).data, { subject: 'app1234567890abc', limit: 20 });
        assert.deepEqual(
            component.activity.map((entry) => entry.when),
            ['2 Dec 03:28', '—']
        );

        stubs.routes['get admin/audit-logs'] = null;
        await component.loadActivity.perform();
        assert.deepEqual(component.activity, []);
        stubs.routes['get admin/audit-logs'] = new Error('x');
        component.activity = [{}];
        await component.loadActivity.perform();
        assert.deepEqual(component.activity, []);

        component.setSheetTab('settings');
        assert.strictEqual(component.sheetTab, 'settings');

        const written = [];
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (value) => written.push(value) } });
        try {
            component.copy('client-id');
            component.copy();
            assert.deepEqual(written, ['client-id', '']);
            Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
            component.copy('x');
            assert.deepEqual(stubs.notifications.success, ['Copied.', 'Copied.', 'Copied.'], 'without a clipboard it still says so');
        } finally {
            // The own property shadowed Navigator.prototype's getter; removing it restores the real one.
            delete navigator.clipboard;
        }
    });
});
