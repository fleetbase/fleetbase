import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, findAll } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import EmberObject from '@ember/object';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminOrganizationsSheetOverviewComponent from '@fleetbase/console/components/admin/organizations/sheet/overview';

module('Integration | Component | admin/organizations/sheet/overview', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/organizations/sheet/overview', AdminOrganizationsSheetOverviewComponent);
        this.runs = [];
        this.onRun = (item) => this.runs.push(item);
    });

    test('an overdue deletion leads, with the figures, the owner and moderation', async function (assert) {
        stubAdminServices(this.owner, { org_moderation: true, org_archive: true });
        this.organization = {
            owner: { name: 'Ron', email: 'ron@acme.test', phone: '+15550100' },
            users_count: 9,
            options: { inactivity_warning_sent_at: '2026-11-01T12:00:00Z' },
        };
        this.usage = { users_count: 10, customers_count: 4, drivers_count: 2, orders_count: 100, api_requests_count: 5, webhook_callbacks_count: 0 };
        this.status = { key: 'deletion_due', date: new Date('2026-12-01T12:00:00Z') };
        await render(hbs`<Admin::Organizations::Sheet::Overview @organization={{this.organization}} @usage={{this.usage}} @status={{this.status}} @onRun={{this.onRun}} />`);

        const component = this.captured.instance;
        assert.deepEqual(component.owner, { name: 'Ron', email: 'r***@acme.test', phone: '+15550100' });
        assert.deepEqual(
            component.figures.map((figure) => [figure.key, figure.value, figure.sub ?? null]),
            [
                ['users', 10, '6 staff · 4 customers'],
                ['drivers', 2, null],
                ['orders', 100, 'all time'],
                ['api', 5, 'all time'],
                ['webhooks', 0, null],
            ]
        );
        assert.deepEqual(component.deletion, { date: '1 Dec', overdue: true, warnedAt: '1 Nov' });
        assert.dom('[data-test-org-callout="deletion"]').containsText('Warned 1 Nov;');
        assert.strictEqual(component.statusLine, 'Active · suspending signs out 10 members and stops API keys');
        assert.true(component.canCancelDeletion);
        assert.strictEqual(component.cancelNote, null);

        await click('[data-test-org-suspend]');
        assert.deepEqual(this.runs.at(-1), { id: 'suspend', disabled: false, isLegacy: false });
        await click('[data-test-org-moderation="deletion"] button');
        assert.deepEqual(this.runs.at(-1), { id: 'cancel-deletion', disabled: false });
        await click(findAll('[data-test-org-moderation="deletion"] button')[1]);
        assert.deepEqual(this.runs.at(-1), { id: 'archive', disabled: false });
    });

    test('a record owner, a suspended or archived status, and little to go on', async function (assert) {
        stubAdminServices(this.owner, {});
        this.organization = { owner: EmberObject.create({ name: 'Ada', email: null, phone: null }), users_count: 1 };
        this.status = { key: 'suspended' };
        await render(hbs`<Admin::Organizations::Sheet::Overview @organization={{this.organization}} @status={{this.status}} @onRun={{this.onRun}} />`);

        const component = this.captured.instance;
        assert.deepEqual(component.owner, { name: 'Ada', email: null, phone: null });
        assert.strictEqual(component.figures[0].value, 1, 'users from the organization without usage');
        assert.strictEqual(component.figures[0].sub, null, 'no customer count, no split');
        assert.strictEqual(component.figures[1].value, '—');
        assert.strictEqual(component.deletion, null);
        assert.strictEqual(component.statusLine, 'Suspended · members cannot sign in and API keys answer 403');
        assert.false(component.canCancelDeletion);
        assert.strictEqual(component.cancelNote, 'Needs organization moderation on the server (core-api PR #359).');
        await click('[data-test-org-moderation="status"] button');
        assert.deepEqual(this.runs.at(-1), { id: 'unsuspend', disabled: false, isLegacy: true });

        this.set('status', { key: 'archived', label: 'Archived · purge 3 Jan' });
        assert.strictEqual(component.statusLine, 'Archived · purge 3 Jan · restore before the purge to bring everything back');
        assert.dom('[data-test-org-moderation="status"] button').doesNotExist();

        this.set('status', { key: 'deletion_due' });
        assert.strictEqual(component.deletion, null, 'a deletion without a date');

        this.set('status', { key: 'deletion_due', date: new Date(Date.now() + 86400000 * 3) });
        assert.false(component.deletion.overdue);
        assert.strictEqual(component.deletion.warnedAt, null);

        this.set('organization', { users_count: 1 });
        assert.strictEqual(component.owner, null);
        this.set('status', undefined);
        assert.strictEqual(component.statusLine, 'Active · suspending signs out 1 member and stops API keys');
        this.set('organization', undefined);
        assert.strictEqual(component.statusLine, 'Active · suspending signs out 0 members and stops API keys');
        assert.strictEqual(component.figures[0].value, '—');
        assert.strictEqual(component.deletion, null);
    });
});
