import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminAuditLogSheetComponent from '@fleetbase/console/components/admin/audit-log/sheet';

module('Integration | Component | admin/audit-log/sheet', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/audit-log/sheet', AdminAuditLogSheetComponent);
    });

    test('it shows one entry: its title, group, byline, changes, reason and subject', async function (assert) {
        this.entry = {
            action: 'settings.mail.updated',
            group: 'platform',
            created_at: '2026-12-17T02:41:00',
            admin: { name: 'Ron' },
            meta: { ip: '203.0.113.24', confirmed: true, impersonation_uuid: 'imp' },
            reason: 'Rotated keys',
            note: 'ticket 12',
            subject_type: 'organization',
            subject_name: 'Acme',
            company_name: 'Acme Holdings',
        };
        this.changes = [{ field: 'host', before: 'a', after: 'b' }];
        await render(hbs`<Admin::AuditLog::Sheet @entry={{this.entry}} @changes={{this.changes}} />`);

        const component = this.captured.instance;
        assert.strictEqual(component.title, 'Mail settings saved');
        assert.strictEqual(component.group, 'Settings');
        assert.strictEqual(component.byline, '17 Dec 02:41 · Ron · 203.0.113.24');
        assert.strictEqual(component.subject, 'organization · Acme · Acme Holdings');
        assert.dom('[data-test-audit-sheet]').containsText('Confirmed with 2FA');
        assert.dom('[data-test-audit-sheet]').containsText('While impersonating');
        assert.dom('[data-test-audit-change="host"]').exists();
        assert.dom('[data-test-audit-sheet]').containsText('Rotated keys · ticket 12');
    });

    test('a sparse entry leaves out what it does not have', async function (assert) {
        this.entry = { action: 'user.created', group: 'unknown', created_at: 'not a date', admin_name: 'Ada', subject_name: 'Bo', company_name: 'Bo' };
        await render(hbs`<Admin::AuditLog::Sheet @entry={{this.entry}} />`);

        const component = this.captured.instance;
        assert.strictEqual(component.group, null);
        assert.strictEqual(component.byline, 'Ada', 'an unreadable date is left out');
        assert.strictEqual(component.subject, 'Bo', 'a company named like the subject is not repeated');
        assert.dom('[data-test-audit-sheet]').doesNotContainText('Reason');

        this.set('entry', { subject_name: 'Solo' });
        assert.strictEqual(component.subject, 'Solo');
        assert.strictEqual(component.byline, '');

        this.set('entry', undefined);
        assert.strictEqual(component.subject, null);
        assert.strictEqual(component.group, null);
        assert.strictEqual(component.byline, '');
        assert.strictEqual(component.title, '—');
    });
});
