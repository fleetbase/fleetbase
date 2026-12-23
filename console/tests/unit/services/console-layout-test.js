import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import Service from '@ember/service';
import window from 'ember-window-mock';
import { shellState } from '@fleetbase/ember-ui/services/shell';
import ConsoleLayoutService, { DEFAULT_LAYOUT, LAYOUTS, OVERRIDE_KEY, isLayout, layoutFromTransition } from '@fleetbase/console/services/console-layout';

class CurrentUserStub extends Service {
    options = {};
    getOption(key) {
        return this.options[key] ?? null;
    }
    setOption(key, value) {
        this.options[key] = value;
    }
}

function throwingStorage() {
    return {
        getItem() {
            throw new Error('blocked');
        },
        setItem() {
            throw new Error('blocked');
        },
        removeItem() {
            throw new Error('blocked');
        },
    };
}

module('Unit | Service | console-layout', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        window.sessionStorage.removeItem(OVERRIDE_KEY);
        this.owner.register('service:current-user', CurrentUserStub);
        this.currentUser = this.owner.lookup('service:current-user');
    });

    hooks.afterEach(function () {
        shellState.reset();
        window.sessionStorage.removeItem(OVERRIDE_KEY);
    });

    test('canvas is the default and the two layouts are canvas and classic', function (assert) {
        const service = this.owner.lookup('service:console-layout');

        assert.deepEqual(LAYOUTS, ['canvas', 'classic']);
        assert.strictEqual(DEFAULT_LAYOUT, 'canvas');
        assert.strictEqual(service.current, 'canvas');
        assert.true(service.isCanvas);
        assert.false(service.isClassic);
        assert.strictEqual(service.alternate, 'classic');
    });

    test('the saved user option wins over the default; unknown values are ignored', function (assert) {
        const service = this.owner.lookup('service:console-layout');

        this.currentUser.options.layout = 'classic';
        assert.strictEqual(service.current, 'classic');
        assert.true(service.isClassic);
        assert.strictEqual(service.alternate, 'canvas');

        this.currentUser.options.layout = 'sideways';
        assert.strictEqual(service.saved, null);
        assert.strictEqual(service.current, 'canvas');
    });

    test('a ?layout= override wins for the session and is restored by a new instance', function (assert) {
        this.currentUser.options.layout = 'canvas';
        const service = this.owner.lookup('service:console-layout');

        assert.false(service.applyOverride('sideways'), 'unknown values are ignored');
        assert.false(service.applyOverride(null));
        assert.strictEqual(service.current, 'canvas');

        assert.true(service.applyOverride('classic'));
        assert.strictEqual(service.current, 'classic');
        assert.strictEqual(window.sessionStorage.getItem(OVERRIDE_KEY), 'classic');

        this.owner.unregister('service:console-layout');
        this.owner.register('service:console-layout', service.constructor);
        assert.strictEqual(this.owner.lookup('service:console-layout').current, 'classic', 'read back from sessionStorage');
    });

    test('switching saves the option and drops the override', function (assert) {
        const service = this.owner.lookup('service:console-layout');
        service.applyOverride('classic');

        assert.false(service.switchTo('sideways'));
        assert.strictEqual(service.current, 'classic');

        assert.true(service.switchTo('canvas'));
        assert.strictEqual(this.currentUser.options.layout, 'canvas');
        assert.strictEqual(service.override, null);
        assert.strictEqual(window.sessionStorage.getItem(OVERRIDE_KEY), null);
        assert.strictEqual(service.current, 'canvas');

        service.switchTo('classic');
        assert.strictEqual(service.current, 'classic', 'the choice applies before the option is read again');
    });

    test('unavailable storage leaves the override in memory only', function (assert) {
        this.owner.unregister('service:console-layout');
        this.owner.register(
            'service:console-layout',
            class extends ConsoleLayoutService {
                get sessionStore() {
                    return throwingStorage();
                }
            }
        );
        const service = this.owner.lookup('service:console-layout');

        assert.strictEqual(service.override, null, 'reading fails quietly');
        assert.true(service.applyOverride('classic'), 'writing fails quietly');
        assert.strictEqual(service.current, 'classic');
        assert.true(service.switchTo('canvas'), 'clearing fails quietly');
        assert.strictEqual(service.current, 'canvas');
    });

    test('changes are pushed to ember-ui’s shell service when it exists', function (assert) {
        // ember-ui ships service:shell, and the resolver finds it even when unregistered, so hide it at lookup.
        const service = this.owner.lookup('service:console-layout');
        const lookup = this.owner.lookup;
        this.owner.lookup = (name, ...rest) => (name === 'service:shell' ? undefined : lookup.call(this.owner, name, ...rest));
        assert.false(service.syncShell(), 'no shell service: nothing to tell');
        this.owner.lookup = lookup;

        this.owner.unregister('service:shell');

        const layouts = [];
        this.owner.register(
            'service:shell',
            class extends Service {
                setLayout(layout) {
                    layouts.push(layout);
                }
            }
        );

        assert.true(service.syncShell());
        service.applyOverride('classic');
        service.switchTo('canvas');
        assert.deepEqual(layouts, ['canvas', 'classic', 'canvas']);
    });

    test('a shell service without setLayout is left alone', function (assert) {
        this.owner.unregister('service:shell');
        this.owner.register('service:shell', class extends Service {});
        assert.false(this.owner.lookup('service:console-layout').syncShell());
    });

    test('the taskbar workspaces are restored only on the canvas', function (assert) {
        let restores = 0;
        class WorkspaceStub extends Service {
            restore() {
                restores++;
            }
        }
        this.owner.register('service:workspace', WorkspaceStub);
        const service = this.owner.lookup('service:console-layout');

        assert.true(service.restoreWorkspace(), 'the canvas (the default) restores');
        assert.strictEqual(restores, 1);

        service.switchTo('classic');
        assert.false(service.restoreWorkspace(), 'the classic layout has no taskbar');
        assert.strictEqual(restores, 1);

        service.switchTo('canvas');
        assert.strictEqual(restores, 2, 'switching to the canvas restores');
    });

    test('the classic layout does not count the canvas of a closed split’s parked pane', function (assert) {
        const service = this.owner.lookup('service:console-layout');
        shellState.mountedCanvases = 1;
        service.switchTo('canvas');
        assert.true(shellState.isCanvas);
        assert.strictEqual(shellState.mountedCanvases, 1, 'the canvas on screen still counts');

        service.switchTo('classic');
        assert.false(shellState.isCanvas, 'engines draw their classic sidebars again');
    });

    test('a workspace service without restore() is left alone', function (assert) {
        this.owner.register('service:workspace', class extends Service {});
        const service = this.owner.lookup('service:console-layout');

        assert.false(service.restoreWorkspace());
    });

    test('a split pane is always the canvas and never restores the workspaces', function (assert) {
        let restores = 0;
        this.owner.register(
            'service:workspace',
            class extends Service {
                restore() {
                    restores++;
                }
            }
        );
        const service = this.owner.lookup('service:console-layout');
        assert.false(service.isSplitPane, 'the main instance');

        this.owner.register('config:split-pane', { url: '/fleet-ops' }, { instantiate: false });
        this.currentUser.options.layout = 'classic';
        assert.true(service.isSplitPane);
        assert.strictEqual(service.current, 'canvas', 'whatever the person chose');
        assert.false(service.restoreWorkspace());
        assert.strictEqual(restores, 0);
    });

    test('isLayout and layoutFromTransition', function (assert) {
        assert.true(isLayout('canvas'));
        assert.false(isLayout('Canvas'));

        assert.strictEqual(layoutFromTransition({ to: { queryParams: { layout: 'classic' } } }), 'classic');
        assert.strictEqual(layoutFromTransition({ to: { queryParams: {} }, intent: { url: '/fleet-ops?layout=classic&x=1' } }), 'classic');
        assert.strictEqual(layoutFromTransition({ intent: { url: '/fleet-ops?x=1' } }), null);
        assert.strictEqual(layoutFromTransition({ intent: { url: '/fleet-ops' } }), null);
        assert.strictEqual(layoutFromTransition({ intent: {} }), null);
        assert.strictEqual(layoutFromTransition(undefined), null);
    });
});
