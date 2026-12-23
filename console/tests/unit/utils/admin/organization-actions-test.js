import { module, test } from 'qunit';
import { organizationActions } from '@fleetbase/console/utils/admin/organization-actions';

const capabilities = (keys = []) => ({
    has: (key) => keys.includes(key),
    note: (key) => `needs ${key}`,
});
const ids = (items) => items.map((item) => item.id);

module('Unit | Utility | admin/organization-actions', function () {
    test('the list follows the organization’s status', function (assert) {
        assert.deepEqual(ids(organizationActions({ key: 'active' }, capabilities())), ['open', 'impersonate', 'limits', 'transfer', 'suspend', 'archive']);
        assert.deepEqual(ids(organizationActions({ key: 'suspended' }, capabilities())), ['open', 'impersonate', 'limits', 'transfer', 'unsuspend', 'archive']);
        assert.deepEqual(ids(organizationActions({ key: 'archived' }, capabilities())), ['open', 'impersonate', 'limits', 'transfer', 'restore']);
    });

    test('the sheet leaves out Open sheet', function (assert) {
        assert.deepEqual(ids(organizationActions({ key: 'active' }, capabilities(), { inSheet: true })), ['impersonate', 'limits', 'transfer', 'suspend', 'archive']);
        assert.ok(ids(organizationActions({ key: 'active' }, capabilities(), {})).includes('open'));
    });

    test('a missing capability disables the action with a note, unless it is always there or legacy', function (assert) {
        const byId = Object.fromEntries(organizationActions({ key: 'active' }, capabilities(['org_archive'])).map((item) => [item.id, item]));

        assert.deepEqual([byId.open.disabled, byId.open.note, byId.open.isLegacy], [false, null, false], 'always');
        assert.deepEqual([byId.suspend.disabled, byId.suspend.isLegacy], [false, true], 'legacy without the capability');
        assert.deepEqual([byId.limits.disabled, byId.limits.note], [true, 'needs org_limits']);
        assert.deepEqual([byId.archive.disabled, byId.archive.note], [false, null]);

        const withModeration = Object.fromEntries(organizationActions({ key: 'active' }, capabilities(['org_moderation'])).map((item) => [item.id, item]));
        assert.false(withModeration.suspend.isLegacy, 'legacy with the capability runs the new endpoint');
    });
});
