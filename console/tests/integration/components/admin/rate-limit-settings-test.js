import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminRateLimitSettingsComponent from '@fleetbase/console/components/admin/rate-limit-settings';

const DEFAULTS = { enabled: true, max_attempts: 120, decay_minutes: 1, track_consumers: true, overrides: [] };

function settingsResponse(settings = {}) {
    return { settings: { ...DEFAULTS, ...settings }, defaults: { ...DEFAULTS }, unlimited_keys: 0 };
}

/** Lets the task's fetch (a native promise, which settled() does not track) resolve. */
function flush() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

module('Integration | Component | admin/rate-limit-settings', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.requests = [];
        this.fail = {};
        this.getResponse = settingsResponse({
            overrides: [
                { company_uuid: 'company-1', company_id: 'company_abc', company_name: 'Acme Pharma', unlimited: false, max_attempts: 600, note: 'bulk import' },
                { company_uuid: 'company-2', company_id: 'company_def', company_name: null, unlimited: true, max_attempts: null, note: '' },
                { company_uuid: '0123456789abcdef', company_id: null, company_name: null, unlimited: false, max_attempts: null, note: '' },
            ],
        });

        class FetchStub extends Service {
            request(method, path, payload) {
                context.requests.push({ method, path, payload });
                if (context.fail[method]) {
                    return Promise.reject(new Error(`${method} failed`));
                }
                return Promise.resolve(context.getResponse);
            }
            get(path) {
                return this.request('get', path);
            }
            post(path, payload) {
                return this.request('post', path, payload);
            }
            delete(path) {
                return this.request('delete', path);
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

        const captured = captureComponent(this.owner, 'admin/rate-limit-settings', AdminRateLimitSettingsComponent);
        this.build = async () => {
            await render(hbs`<Admin::RateLimitSettings />`);
            await flush();
            return captured.instance;
        };
    });

    test('overrides are rows; an orphaned one says so', async function (assert) {
        const component = await this.build();

        const [acme, def, orphan] = component.rows;
        assert.deepEqual(
            { name: acme.name, sub: acme.sub, orphaned: acme.orphaned },
            { name: 'Acme Pharma', sub: '600 / min · bulk import', orphaned: false },
            'a named override shows its limit and note'
        );
        assert.deepEqual({ name: def.name, sub: def.sub }, { name: 'company_def', sub: 'Unlimited' }, 'without a name it shows the public id');
        assert.deepEqual(
            { name: orphan.name, sub: orphan.sub, orphaned: orphan.orphaned },
            { name: 'Unknown organization', sub: '01234567… · organization no longer exists', orphaned: true }
        );

        assert.dom('[data-test-override-row="0123456789abcdef"]').hasClass('is-orphaned').containsText('Orphaned');
        assert.dom('[data-test-override-row="company-1"]').containsText('Acme Pharma');

        component.decayMinutes = 5;
        assert.strictEqual(component.windowLabel, '5 min');
        assert.strictEqual(component.rows[0].sub, '600 / 5 min · bulk import');
        component.overrides[0].max_attempts = null;
        assert.strictEqual(component.rows[0].sub, '— / 5 min · bulk import', 'a missing limit shows a dash');
    });

    test('edits are named in the save bar, and discard brings back the loaded settings', async function (assert) {
        const component = await this.build();
        assert.deepEqual(component.changes, []);

        component.toggleEnabled(false);
        component.setNumber('maxAttempts', { target: { value: '200' } });
        component.setNumber('decayMinutes', { target: { value: '2' } });
        component.toggleTrackConsumers(false);
        const [acme] = component.overrides;
        component.setOverride(acme, 'note', { target: { value: 'nightly import' } });
        assert.deepEqual(component.changes, ['Rate limiting', 'Requests per minute', 'Window', 'Track consumers', 'Organization overrides']);

        component.setOverride(acme, 'unlimited', true);
        assert.true(component.overrides[0].unlimited, 'a toggle passes its value straight through');

        component.discard();
        assert.deepEqual(component.changes, []);
        assert.strictEqual(component.overrides[0].note, 'bulk import');
    });

    test('editing, adding and removing overrides', async function (assert) {
        const component = await this.build();
        const [acme, def] = component.overrides;

        await click('[data-test-override-row="company-1"] [data-test-override-edit]');
        assert.strictEqual(component.editing, acme);
        assert.true(component.rows[0].isEditing);
        assert.dom('[aria-label="Requests for Acme Pharma"]').hasValue('600');
        component.edit(acme);
        assert.strictEqual(component.editing, null, 'editing again closes it');

        await click('[data-test-add-override]');
        assert.true(component.adding);
        component.pick({ uuid: 'company-9', public_id: 'company_xyz', name: 'Zeta' });
        assert.false(component.adding);
        assert.strictEqual(component.editing.company_uuid, 'company-9', 'the new override opens for editing');
        assert.strictEqual(component.editing.max_attempts, 240, 'it starts at twice the default');

        component.edit(def);
        component.remove(def);
        assert.strictEqual(component.editing, null, 'removing the open override closes it');
        component.remove(acme);
        assert.deepEqual(
            component.overrides.map((override) => override.company_uuid),
            ['0123456789abcdef', 'company-9']
        );

        await click('[data-test-override-row="0123456789abcdef"] [data-test-override-remove]');
        component.remove(component.overrides[0]);
        assert.strictEqual(component.overrides.length, 0);
        await settled();
        assert.dom('[data-test-overrides]').containsText('No overrides: every organization has the default limit.');

        component.pick(null);
        assert.strictEqual(component.editing, null, 'a pick that adds nothing opens nothing');

        component.toggleAdding();
        await settled();
        assert.dom('[data-test-overrides]').doesNotContainText('No overrides', 'the empty line hides while adding');
    });

    test('before anything loads, there is nothing to save, and discard falls back to the defaults', async function (assert) {
        this.fail.get = true;
        const component = await this.build();

        assert.strictEqual(component.saved, null);
        assert.deepEqual(component.changes, []);
        component.discard();
        assert.strictEqual(component.maxAttempts, 120);
        assert.deepEqual(component.changes, [], 'discarding takes the defaults as the baseline');
    });

    test('an empty answer is taken as no settings', async function (assert) {
        this.getResponse = undefined;
        const component = await this.build();

        assert.strictEqual(component.maxAttempts, 120);
        assert.deepEqual(component.rows, []);
        assert.deepEqual(component.changes, []);
        assert.deepEqual(component.lastResponse, {}, 'kept as an empty answer, for discard');
    });
});
