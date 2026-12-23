import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminDatabaseSettingsComponent from '@fleetbase/console/components/admin/database-settings';

/**
 * Lets the health check's fetch (a native promise, which settled() does not track) resolve.
 */
function flush() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

module('Integration | Component | admin/database-settings', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.capabilities = { health: true };
        this.health = {
            checks: [
                { key: 'database', status: 'ok', summary: 'Answered in 3 ms', detail: 'mysql · fleetbase' },
                { key: 'cache', status: 'warning', summary: 'Slow to answer' },
            ],
        };

        class FetchStub extends Service {
            get(path) {
                context.requests.push(path);
                if (path === 'admin/capabilities') {
                    return Promise.resolve({ capabilities: context.capabilities });
                }
                return Promise.resolve(context.health);
            }
        }

        this.owner.register('service:fetch', FetchStub);

        const captured = captureComponent(this.owner, 'admin/database-settings', AdminDatabaseSettingsComponent);
        this.build = async () => {
            await render(hbs`<Admin::DatabaseSettings />`);
            await flush();
            await flush();
            await settled();
            return captured.instance;
        };
    });

    test('it reports the database and the cache from the live health checks', async function (assert) {
        const component = await this.build();

        assert.deepEqual(this.requests, ['admin/capabilities', 'admin/health']);
        assert.true(component.loaded);
        assert.true(component.hasLiveChecks);
        assert.deepEqual(component.database, { status: 'ok', label: 'Connected', tone: 'ok', summary: 'Answered in 3 ms', detail: 'mysql · fleetbase' });
        assert.deepEqual(component.cache, { status: 'warning', label: 'Warning', tone: 'warn', summary: 'Slow to answer', detail: '' });

        assert.dom('[data-test-database-connection]').containsText('Connected');
        assert.dom('[data-test-database-connection]').containsText('mysql · fleetbase', 'the detail is the row’s line');
        assert.dom('[data-test-database-cache]').containsText('Warning');
        assert.dom('[data-test-database-cache]').containsText('Slow to answer', 'without a detail, the summary is');
    });

    test('a check the report leaves out reads as unknown', async function (assert) {
        this.health = { checks: [] };
        const component = await this.build();

        assert.strictEqual(component.database, null);
        assert.strictEqual(component.cache, null);
        assert.dom('[data-test-database-connection]').containsText('Unknown');
        assert.dom('[data-test-database-connection]').containsText('Not reported');
        assert.dom('[data-test-database-cache]').containsText('Unknown');
    });

    test('a server without live checks says what it waits on', async function (assert) {
        this.capabilities = {};
        const component = await this.build();

        assert.deepEqual(this.requests, ['admin/capabilities'], 'the health report is not asked for');
        assert.true(component.loaded);
        assert.false(component.hasLiveChecks);
        assert.strictEqual(component.health, null);
        assert.strictEqual(component.database, null, 'no report, no database row');
        assert.strictEqual(component.cache, null, 'no report, no cache row');
        assert.strictEqual(component.pendingNote, 'Needs live health checks on the server (core-api PR #360).');
        assert.dom('[data-test-database-connection]').containsText('Live checks pending');
        assert.dom('[data-test-database-connection]').containsText(component.pendingNote);
        assert.dom('[data-test-database-cache]').containsText('Live checks pending');
    });

    test('a page closed before the checks answer is left alone', async function (assert) {
        let resolve;
        const pending = new Promise((done) => (resolve = done));
        this.owner.register(
            'service:admin-capabilities',
            class extends Service {
                load() {
                    return pending;
                }
                has() {
                    return false;
                }
                note() {
                    return '';
                }
            }
        );
        this.set('show', true);
        const captured = captureComponent(this.owner, 'admin/database-settings', AdminDatabaseSettingsComponent);
        await render(hbs`{{#if this.show}}<Admin::DatabaseSettings />{{/if}}`);
        const component = captured.instance;

        this.set('show', false);
        await settled();
        resolve();
        await flush();

        assert.true(component.isDestroyed);
        assert.false(component.loaded, 'nothing was written to the destroyed page');
    });
});
