import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import Service from '@ember/service';

module('Unit | Route | invite/for-user', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        this.requests = [];
        this.answer = () => Promise.resolve({ invited_by: 'Marcus Lee' });
        const context = this;

        class FetchStub extends Service {
            get(...args) {
                context.requests.push(args);
                return context.answer();
            }
        }
        this.owner.register('service:fetch', FetchStub);

        this.route = this.owner.lookup('route:invite/for-user');
        this.route.store.findRecord = (type, id) => Promise.resolve(`${type}:${id}`);
    });

    test('model loads the brand and the invitation', async function (assert) {
        const model = await this.route.model({ public_id: 'invite/1' });

        assert.deepEqual(model, { brand: 'brand:1', invitation: { invited_by: 'Marcus Lee' }, hasEnded: false });
        assert.deepEqual(this.requests, [['users/company-invite/invite%2F1', {}, { rawError: true }]]);
    });

    test('an invitation the server no longer knows has ended', async function (assert) {
        this.answer = () => Promise.reject({ code: 'invitation_not_found' });

        assert.deepEqual(await this.route.model({ public_id: 'invite_1' }), { brand: 'brand:1', invitation: null, hasEnded: true });
    });

    test('any other failure still lets the reader enter a code', async function (assert) {
        this.answer = () => Promise.reject(new Error('not found'));
        assert.deepEqual(await this.route.model({ public_id: 'invite_1' }), { brand: 'brand:1', invitation: null, hasEnded: false });

        this.answer = () => Promise.reject();
        assert.deepEqual(await this.route.loadInvitation('invite_1'), { invitation: null, hasEnded: false });
    });
});
