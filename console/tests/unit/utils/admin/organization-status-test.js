import { module, test } from 'qunit';
import EmberObject from '@ember/object';
import organizationStatus, { read } from '@fleetbase/console/utils/admin/organization-status';

module('Unit | Utility | admin/organization-status', function () {
    test('read takes a value from a record or a plain object', function (assert) {
        assert.strictEqual(read(EmberObject.create({ status: 'active' }), 'status'), 'active');
        assert.strictEqual(read({ status: 'suspended' }, 'status'), 'suspended');
        assert.strictEqual(read(null, 'status'), undefined);
    });

    test('no status is Active, not Pending', function (assert) {
        assert.deepEqual(organizationStatus({ status: null }), { key: 'active', label: 'Active', tone: 'ok' });
        assert.deepEqual(organizationStatus(null), { key: 'active', label: 'Active', tone: 'ok' });
        assert.strictEqual(organizationStatus({ status: 'active', onboarding_completed: true }).key, 'active');
    });

    test('archived shows its purge date, from the record or its options', function (assert) {
        assert.deepEqual(organizationStatus(EmberObject.create({ status: 'archived', purge_at: '2027-01-14T00:00:00Z' })), {
            key: 'archived',
            label: 'Archived · purge 14 Jan',
            tone: 'neutral',
        });
        assert.strictEqual(organizationStatus({ status: 'archived', options: { purge_at: '2027-02-03T12:00:00Z' } }).label, 'Archived · purge 3 Feb');
        assert.strictEqual(organizationStatus({ status: 'archived' }).label, 'Archived');
        assert.strictEqual(organizationStatus({ status: 'archived', purge_at: 'soon' }).label, 'Archived', 'an unreadable date is left out');
    });

    test('suspended, disabled and inactive', function (assert) {
        assert.deepEqual(organizationStatus({ status: 'suspended' }), { key: 'suspended', label: 'Suspended', tone: 'critical' });
        assert.deepEqual(organizationStatus({ status: 'disabled' }), { key: 'disabled', label: 'Disabled', tone: 'neutral' });
        assert.deepEqual(organizationStatus({ status: 'inactive' }), { key: 'inactive', label: 'Inactive', tone: 'neutral' });
    });

    test('a scheduled deletion reads Deletion due, from the options or the record', function (assert) {
        const fromOptions = organizationStatus({ status: 'active', options: { scheduled_deletion_at: '2027-01-14T10:00:00Z' } });
        assert.strictEqual(fromOptions.key, 'deletion_due');
        assert.strictEqual(fromOptions.label, 'Deletion due');
        assert.strictEqual(fromOptions.tone, 'warn');
        assert.strictEqual(fromOptions.dateLabel, 'Deletion due 14 Jan');
        assert.true(fromOptions.date instanceof Date);

        assert.strictEqual(organizationStatus({ scheduled_deletion_at: new Date(2027, 0, 2) }).dateLabel, 'Deletion due 2 Jan');
    });

    test('an organization still onboarding', function (assert) {
        assert.deepEqual(organizationStatus({ onboarding_completed: false }), { key: 'onboarding', label: 'Onboarding', tone: 'warn' });
    });
});
