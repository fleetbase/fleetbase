import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminPagesUpdatesComponent from '@fleetbase/console/components/admin/pages/updates';

module('Integration | Component | admin/pages/updates', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/pages/updates', AdminPagesUpdatesComponent);
    });

    test('it shows the running version against the latest, and checks again', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get updates/status'] = {
            current: 'v0.9.0',
            latest: 'v0.10.0',
            level: 'critical',
            released_at: '2026-12-20',
            minimum_supported: 'v0.8.0',
            checked_at: '2026-12-22T10:00:00Z',
            security_advisories: [
                { id: 'GHSA-1', summary: 'XSS' },
                { title: 'Token leak', severity: 'High' },
            ],
            release_notes_url: 'https://example.test/notes',
            upgrade_guide_url: 'https://example.test/guide',
        };
        await render(hbs`<Admin::Pages::Updates />`);

        const component = this.captured.instance;
        assert.deepEqual([component.tone, component.label], ['danger', 'Security fix available']);
        assert.dom('[data-test-admin-updates-current]').hasText('v0.9.0');
        assert.dom(this.element).containsText('GHSA-1');
        assert.dom(this.element).containsText('Token leak');
        assert.dom(this.element).containsText('Upgrade guide');

        stubs.routes['post updates/check'] = { level: 'info', checked: true };
        await click('[data-test-admin-updates-check]');
        assert.deepEqual(stubs.requests.at(-1).path, 'updates/check');
        assert.deepEqual([component.tone, component.label], ['info', 'Update available']);
        assert.dom(this.element).containsText('Not checked yet');

        stubs.routes['post updates/check'] = new Error('offline');
        await click('[data-test-admin-updates-check]');
        assert.deepEqual(stubs.notifications.serverError, ['offline']);
        assert.strictEqual(component.status.level, 'info', 'a failed check keeps the last status');

        component.status = { checked: false };
        assert.deepEqual([component.tone, component.label], ['default', 'Not checked']);
        component.status = { level: 'warning' };
        assert.strictEqual(component.label, 'No longer supported');
        component.status = { level: 'bogus' };
        assert.strictEqual(component.label, 'Up to date');
    });

    test('while the status loads there is none', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        let finish;
        stubs.routes['get updates/status'] = () => new Promise((resolve) => (finish = resolve));
        await render(hbs`<Admin::Pages::Updates />`);
        const component = this.captured.instance;

        assert.strictEqual(component.status, null);
        finish({ current: 'v1.0.0', latest: 'v1.0.0' });
        await component.load.last;
        assert.strictEqual(component.status.current, 'v1.0.0');
    });

    test('a status that does not answer says so', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get updates/status'] = new Error('down');
        await render(hbs`<Admin::Pages::Updates />`);

        assert.strictEqual(this.captured.instance.status, null);
        assert.deepEqual([this.captured.instance.tone, this.captured.instance.label], ['success', 'Up to date']);
        assert.dom(this.element).containsText('The update check did not answer');
    });
});
