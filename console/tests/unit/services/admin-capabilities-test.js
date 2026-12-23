import { module, test } from 'qunit';
import Service from '@ember/service';
import { setupTest } from '@fleetbase/console/tests/helpers';
import { PENDING, PULL_REQUESTS } from '@fleetbase/console/services/admin-capabilities';

module('Unit | Service | admin-capabilities', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        const self = this;
        this.requests = 0;
        this.response = { capabilities: { health: true, jobs: false, audit_log: 'yes' } };
        this.owner.register(
            'service:fetch',
            class extends Service {
                get(path) {
                    self.requests++;
                    self.path = path;
                    return self.response instanceof Error ? Promise.reject(self.response) : Promise.resolve(self.response);
                }
            }
        );
        this.service = this.owner.lookup('service:admin-capabilities');
    });

    test('before loading the server has nothing', function (assert) {
        assert.false(this.service.loaded);
        assert.false(this.service.has('health'));
        assert.deepEqual(this.service.capabilities, {});
    });

    test('loads once and has only what the server says is true', async function (assert) {
        const first = this.service.load();
        assert.strictEqual(this.service.load(), first, 'a second call shares the request');
        await first;

        assert.strictEqual(this.requests, 1);
        assert.strictEqual(this.path, 'admin/capabilities');
        assert.true(this.service.loaded);
        assert.true(this.service.has('health'));
        assert.false(this.service.has('jobs'));
        assert.false(this.service.has('audit_log'), 'only true counts');
    });

    test('an answer without capabilities, and a server without the endpoint, have none', async function (assert) {
        this.response = null;
        await this.service.load();
        assert.deepEqual(this.service.capabilities, {});
        assert.true(this.service.loaded);

        const other = this.owner.factoryFor('service:admin-capabilities').create();
        this.response = new Error('404');
        await other.load();
        assert.deepEqual(other.capabilities, {});
        assert.true(other.loaded);
    });

    test('note names the pull request that adds a capability, and nothing once it is there', async function (assert) {
        await this.service.load();
        const { has, note } = this.service;

        assert.true(has('health'), 'bound, so it can be handed to a template');
        assert.strictEqual(note('health'), '');
        assert.strictEqual(note('jobs'), `Needs failed jobs and queues on the server (core-api PR #${PULL_REQUESTS.C}).`);
        assert.strictEqual(note('teleport'), 'Not available on this server yet.');

        PENDING.test_unmerged = { pr: 'Z', title: 'a test feature' };
        try {
            assert.strictEqual(note('test_unmerged'), 'Needs a test feature on the server (core-api PR Z, not merged yet).');
        } finally {
            delete PENDING.test_unmerged;
        }
    });
});
