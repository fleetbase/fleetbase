import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, settled, fillIn } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminDataRetentionComponent from '@fleetbase/console/components/admin/data-retention';

/**
 * Lets the task's fetch (a native promise, which settled() does not track) resolve.
 */
function flush() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

const ROWS = [
    { key: 'ledger.invoices', source: 'ledger', title: 'Invoices', days: 365, min: 30, max: 3650, group_title: 'Ledger records', extension: 'Ledger' },
    { key: 'audit', title: 'Admin audit log', description: 'Every admin action', days: 365, min: 30, max: 3650 },
    { key: 'api', source: 'core', title: 'API logs', days: 30 },
    { key: 'fleetops.positions', source: 'fleetops', title: 'Positions', days: 90, source_title: 'Fleet-Ops' },
    { key: 'pallet.moves', source: 'pallet', title: 'Stock moves', days: 180 },
];

module('Integration | Component | admin/data-retention', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.getResponse = { rows: ROWS };
        this.putResponse = { rows: ROWS.map((row) => (row.key === 'api' ? { ...row, days: 60 } : row)) };
        this.fail = {};

        class FetchStub extends Service {
            get(path) {
                context.requests.push({ method: 'get', path });
                if (context.pending) {
                    return context.pending;
                }
                return context.fail.get ? Promise.reject(new Error('get failed')) : Promise.resolve(context.getResponse);
            }
            put(path, payload) {
                context.requests.push({ method: 'put', path, payload });
                return context.fail.put ? Promise.reject(new Error('put failed')) : Promise.resolve(context.putResponse);
            }
        }
        class NotificationsStub extends Service {
            successes = [];
            errors = [];
            success(message) {
                this.successes.push(message);
            }
            serverError(error) {
                this.errors.push(error.message);
            }
        }

        this.owner.register('service:fetch', FetchStub);
        this.owner.register('service:notifications', NotificationsStub);
        this.notifications = () => this.owner.lookup('service:notifications');

        const captured = captureComponent(this.owner, 'admin/data-retention', AdminDataRetentionComponent);
        this.build = async (template = hbs`<Admin::DataRetention />`) => {
            await render(template);
            await flush();
            await settled();
            return captured.instance;
        };
    });

    test('it groups the rows: core first, then each extension under its title and badge', async function (assert) {
        const component = await this.build();

        assert.deepEqual(this.requests[0], { method: 'get', path: 'admin/retention' });
        assert.deepEqual(
            component.groups.map(({ source, title, badge, isCore }) => ({ source, title, badge, isCore })),
            [
                { source: 'core', title: 'Core logs', badge: null, isCore: true },
                { source: 'ledger', title: 'Ledger records', badge: 'Ledger', isCore: false },
                { source: 'fleetops', title: 'Fleet-Ops', badge: 'Extension', isCore: false },
                { source: 'pallet', title: 'Pallet', badge: 'Extension', isCore: false },
            ],
            'a row without a source is core; an extension is titled by its group, its source title or its capitalised name'
        );
        assert.deepEqual(
            component.groups[0].rows.map((row) => row.key),
            ['audit', 'api']
        );

        assert.dom('[data-test-retention-group]').exists({ count: 4 });
        assert.dom('[data-test-retention-group="core"]').containsText('Core logs');
        assert.dom('[data-test-retention-group="core"]').containsText('Every admin action');
        assert.dom('[data-test-retention-group="ledger"]').containsText('Ledger records');
        assert.dom('#retention-audit').hasValue('365');
        assert.dom('#retention-audit').hasAttribute('min', '30');
        assert.dom('#retention-audit').hasAttribute('max', '3650');
        assert.dom('[data-test-retention-row="audit"] .fb-settings-unit').doesNotHaveClass('is-edited');
        assert.deepEqual(component.edits, []);
        assert.dom('[data-test-admin-sections]').doesNotExist('no slot, no extension sections');
    });

    test('an edit is clamped to the row’s bounds, marked, and listed for the bar; the same days or a blank undoes it', async function (assert) {
        const component = await this.build();

        await fillIn('#retention-audit', '10');
        assert.strictEqual(component.draft.audit, 30, 'below the minimum reads as the minimum');
        await fillIn('#retention-audit', '99999');
        assert.strictEqual(component.draft.audit, 3650, 'above the maximum reads as the maximum');
        assert.dom('#retention-audit').hasValue('3650');
        assert.dom('[data-test-retention-row="audit"] .fb-settings-unit').hasClass('is-edited');

        await fillIn('#retention-api', '0');
        assert.strictEqual(component.draft.api, 1, 'without a minimum the floor is one day');
        await fillIn('#retention-api', '45');
        assert.strictEqual(component.draft.api, 45, 'without a maximum any count above the floor stands');

        assert.deepEqual(component.edits, ['Admin audit log 365 → 3650 days', 'API logs 30 → 45 days']);

        await fillIn('#retention-audit', '365');
        assert.false('audit' in component.draft, 'back to the saved days is no edit');
        await fillIn('#retention-api', '');
        assert.false('api' in component.draft, 'a blank is no edit');
        assert.deepEqual(component.edits, []);

        await fillIn('#retention-api', '45');
        component.discard();
        await settled();
        assert.deepEqual(component.draft, {}, 'discard drops every edit');
        assert.dom('#retention-api').hasValue('30');
    });

    test('saving sends the edits, takes the rows back and clears the draft', async function (assert) {
        const component = await this.build();

        await fillIn('#retention-api', '60');
        await component.save.perform();
        await settled();

        assert.deepEqual(this.requests.at(-1), { method: 'put', path: 'admin/retention', payload: { days: { api: 60 } } });
        assert.deepEqual(component.draft, {});
        assert.strictEqual(component.rows.find((row) => row.key === 'api').days, 60);
        assert.dom('#retention-api').hasValue('60');
        assert.deepEqual(this.notifications().successes, ['Retention saved.']);
    });

    test('a save that answers without rows keeps the ones on screen; a failed one keeps the draft', async function (assert) {
        const component = await this.build();

        this.putResponse = null;
        await fillIn('#retention-api', '60');
        await component.save.perform();
        assert.strictEqual(component.rows.length, ROWS.length, 'the rows are kept');
        assert.deepEqual(component.draft, {});

        this.fail.put = true;
        await fillIn('#retention-api', '61');
        await component.save.perform();
        assert.deepEqual(component.draft, { api: 61 }, 'the edit waits for another try');
        assert.deepEqual(this.notifications().errors, ['put failed']);
    });

    test('a load that fails shows the warning instead of the page', async function (assert) {
        this.fail.get = true;
        const component = await this.build();

        assert.true(component.failed);
        assert.dom('.console-admin-pending').containsText('Retention could not be loaded');
        assert.dom('[data-test-admin-retention]').doesNotExist();
        assert.dom('[data-test-retention-draft]').doesNotExist();

        this.fail.get = false;
        await component.load.perform();
        await settled();
        assert.false(component.failed, 'loading again clears it');
        assert.dom('[data-test-admin-retention]').exists();
    });

    test('an answer without rows shows no groups', async function (assert) {
        this.getResponse = null;
        const component = await this.build();

        assert.deepEqual(component.rows, []);
        assert.deepEqual(component.groups, []);
        assert.dom('[data-test-retention-group]').doesNotExist();
    });

    test('while the rows load, the settings bar is told of no edits', async function (assert) {
        let resolve;
        this.pending = new Promise((done) => (resolve = done));
        await render(hbs`<Admin::DataRetention />`);
        const drafts = this.owner.lookup('service:settings-draft');

        assert.strictEqual(drafts.sources.length, 1, 'the page is a source of the bar');
        assert.deepEqual(drafts.editedSources, [], 'no rows yet, nothing edited');

        resolve({ rows: ROWS });
        await flush();
        await settled();
        await fillIn('#retention-api', '45');
        assert.strictEqual(drafts.editedSources.length, 1, 'an edit reaches the bar');
        assert.deepEqual(drafts.editedSources[0].fields, ['API logs 30 → 45 days']);
    });
});
