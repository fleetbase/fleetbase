import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminOrganizationsSheetExtensionsComponent from '@fleetbase/console/components/admin/organizations/sheet/extensions';

const EXTENSIONS = [
    { name: '@fleetbase/fleetops-engine', fleetbase: { title: 'Fleet-Ops' }, version: '1.0.0' },
    { package: { name: '@fleetbase/storefront-engine' }, extension: 'Storefront', version: '2.0.0' },
    { name: '@fleetbase/ledger-engine', version: '3.0.0' },
    { name: '@acme/pallet-engine', version: '0.1.0' },
];

module('Integration | Component | admin/organizations/sheet/extensions', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/organizations/sheet/extensions', AdminOrganizationsSheetExtensionsComponent);
        this.organization = { uuid: 'org-uuid', name: 'Acme' };
        this.application = this.owner.application;
        this.saved = this.application.extensions;
        this.application.extensions = EXTENSIONS;
    });

    hooks.afterEach(function () {
        this.application.extensions = this.saved;
    });

    test('it shows which extensions the organization has', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get companies/org-uuid/extensions'] = {
            installs: [{ extension: { package: { name: '@fleetbase/fleetops-engine' } } }, { package_name: '@fleetbase/storefront-engine' }],
        };
        await render(hbs`<Admin::Organizations::Sheet::Extensions @organization={{this.organization}} />`);

        const component = this.captured.instance;
        assert.deepEqual(
            component.rows.map((row) => [row.title, row.state, row.tone, row.canInstall, row.isInstalled]),
            [
                ['@acme/pallet-engine', 'Not installed', 'neutral', true, false],
                ['@fleetbase/ledger-engine', 'Instance-wide', 'info', false, false],
                ['Fleet-Ops', 'Installed', 'ok', true, true],
                ['Storefront', 'Installed', 'ok', true, true],
            ]
        );
        assert.strictEqual(component.summary, 'Acme has 2 extensions installed.');
        assert.dom('[data-test-org-extension]').exists({ count: 4 });

        component.installed = [{ name: '@acme/pallet-engine' }];
        assert.strictEqual(component.summary, 'Acme has 1 extension installed.');
        component.installed = [];
        assert.strictEqual(component.summary, 'Acme has no extensions installed.');
    });

    test('other answer shapes, and a server that cannot list installs', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get companies/org-uuid/extensions'] = { extensions: [{ name: '@acme/pallet-engine' }] };
        await render(hbs`<Admin::Organizations::Sheet::Extensions @organization={{this.organization}} />`);
        const component = this.captured.instance;
        assert.deepEqual(component.installed, [{ name: '@acme/pallet-engine' }]);

        stubs.routes['get companies/org-uuid/extensions'] = [{ name: 'x' }];
        await component.load.perform();
        assert.deepEqual(component.installed, [{ name: 'x' }], 'a bare list');

        stubs.routes['get companies/org-uuid/extensions'] = null;
        await component.load.perform();
        assert.deepEqual(component.installed, [], 'nothing is no installs');

        stubs.routes['get companies/org-uuid/extensions'] = new Error('404');
        await component.load.perform();
        await settled();
        assert.strictEqual(component.installed, null);
        assert.strictEqual(component.summary, "This server cannot list Acme's own installs yet; instance-wide extensions serve every organization.");
        assert.strictEqual(component.rows.find((row) => row.title === 'Fleet-Ops').state, 'Unknown');

        this.application.extensions = undefined;
        assert.deepEqual(component.rows, [], 'an app without extensions lists none');
    });
});
