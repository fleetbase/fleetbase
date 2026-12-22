import { module, test } from 'qunit';
import FaIcon from '@fortawesome/ember-fontawesome/components/fa-icon';
import iconPacks from '@fleetbase/console/utils/icon-packs';
import { initialize } from '@fleetbase/console/instance-initializers/load-icon-packs';

/** A router that hands back the routeDidChange listener instead of keeping it. */
function appInstance(listeners) {
    return { lookup: (name) => (name === 'service:router' ? { one: (event, listener) => listeners.push([event, listener]) } : null) };
}

module('Unit | Instance Initializer | load-icon-packs', function (hooks) {
    hooks.beforeEach(function () {
        this.getter = Object.getOwnPropertyDescriptor(FaIcon.prototype, 'abstractIcon');
        this.addresses = iconPacks.addresses;
        this.requestIdleCallback = window.requestIdleCallback;
        this.requests = 0;
        iconPacks.request = () => this.requests++;
    });

    hooks.afterEach(function () {
        Object.defineProperty(FaIcon.prototype, 'abstractIcon', this.getter);
        iconPacks.addresses = this.addresses;
        delete iconPacks.request;
        window.requestIdleCallback = this.requestIdleCallback;
    });

    test('a build with every icon in it does nothing', function (assert) {
        const listeners = [];
        iconPacks.addresses = {};

        initialize(appInstance(listeners));

        assert.deepEqual(listeners, []);
        assert.strictEqual(Object.getOwnPropertyDescriptor(FaIcon.prototype, 'abstractIcon').get, this.getter.get, 'icons are drawn as they are');
    });

    test('otherwise the packs download when the browser is idle after the first page', function (assert) {
        const listeners = [];
        const idle = [];
        iconPacks.addresses = { 'free-solid-svg-icons': '/assets/icons-solid.js' };
        window.requestIdleCallback = (callback) => idle.push(callback);

        initialize(appInstance(listeners));

        assert.notStrictEqual(Object.getOwnPropertyDescriptor(FaIcon.prototype, 'abstractIcon').get, this.getter.get, 'a blank icon asks for its pack');
        assert.deepEqual(
            listeners.map(([event]) => event),
            ['routeDidChange']
        );
        listeners[0][1]();
        assert.strictEqual(this.requests, 0, 'not while the page is drawn');
        idle[0]();
        assert.strictEqual(this.requests, 1);
    });

    test('a browser without requestIdleCallback waits a moment instead', async function (assert) {
        const listeners = [];
        iconPacks.addresses = { 'free-solid-svg-icons': '/assets/icons-solid.js' };
        window.requestIdleCallback = undefined;

        initialize(appInstance(listeners));
        listeners[0][1]();
        assert.strictEqual(this.requests, 0);

        await new Promise((resolve) => setTimeout(resolve, 250));
        assert.strictEqual(this.requests, 1);
    });
});
