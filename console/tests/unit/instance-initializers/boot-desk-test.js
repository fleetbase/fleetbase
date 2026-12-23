import { initialize } from '@fleetbase/console/instance-initializers/boot-desk';
import { module, test } from 'qunit';

module('Unit | Instance Initializer | boot-desk', function (hooks) {
    hooks.beforeEach(function () {
        this.boot = window.fleetbaseBoot;
        this.started = 0;
        this.instance = { lookup: () => ({ start: () => this.started++ }) };
    });

    hooks.afterEach(function () {
        window.fleetbaseBoot = this.boot;
    });

    test('pages are kept where the start screen can draw them', function (assert) {
        window.fleetbaseBoot = undefined;
        initialize(this.instance);
        assert.strictEqual(this.started, 0);

        window.fleetbaseBoot = { drawn: true };
        initialize(this.instance);
        assert.strictEqual(this.started, 1);
    });

    test('it can never stop the app', function (assert) {
        const original = console.error;
        console.error = () => assert.step('reported');
        window.fleetbaseBoot = { drawn: true };
        try {
            initialize({
                lookup() {
                    throw new Error('broken');
                },
            });
        } finally {
            console.error = original;
        }
        assert.verifySteps(['reported']);
    });
});
