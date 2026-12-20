import waitForStyles, { initialize } from '@fleetbase/console/initializers/wait-for-styles';
import { module, test } from 'qunit';

module('Unit | Initializer | wait-for-styles', function (hooks) {
    hooks.beforeEach(function () {
        this.calls = [];
        this.application = { deferReadiness: () => this.calls.push('defer'), advanceReadiness: () => this.calls.push('advance') };
    });

    test('the app waits for the styles the start screen loads', async function (assert) {
        await initialize(this.application, Promise.resolve());
        assert.deepEqual(this.calls, ['defer', 'advance']);
    });

    test('a style file that fails does not stop it', async function (assert) {
        await initialize(this.application, Promise.reject(new Error('gone')));
        assert.deepEqual(this.calls, ['defer', 'advance']);
    });

    test('without the start screen it does nothing', function (assert) {
        waitForStyles.initialize(this.application);
        assert.deepEqual(this.calls, []);
    });
});
