import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import Service from '@ember/service';
import window from 'ember-window-mock';
import { shellState } from '@fleetbase/ember-ui/services/shell';
import { OVERRIDE_KEY } from '@fleetbase/console/services/console-layout';

class CurrentUserStub extends Service {
    options = {};
    getOption(key) {
        return this.options[key] ?? null;
    }
    setOption(key, value) {
        this.options[key] = value;
    }
}

module('Unit | Service | console-layout', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        window.sessionStorage.removeItem(OVERRIDE_KEY);
        this.owner.register('service:current-user', CurrentUserStub);
        this.currentUser = this.owner.lookup('service:current-user');
        this.restores = 0;
        const context = this;
        this.owner.register(
            'service:workspace',
            class extends Service {
                restore() {
                    context.restores++;
                }
            }
        );
        this.service = this.owner.lookup('service:console-layout');
    });

    hooks.afterEach(function () {
        shellState.reset();
        window.sessionStorage.removeItem(OVERRIDE_KEY);
    });

    test('a classic layout chosen in an earlier console is forgotten', function (assert) {
        this.currentUser.options.layout = 'classic';
        window.sessionStorage.setItem(OVERRIDE_KEY, 'classic');

        this.service.forgetClassic();

        assert.strictEqual(this.currentUser.options.layout, 'canvas', 'the saved choice');
        assert.strictEqual(window.sessionStorage.getItem(OVERRIDE_KEY), null, 'and the one for this session');
    });

    test('nothing is saved for a person who never chose classic', function (assert) {
        this.service.forgetClassic();
        assert.deepEqual(this.currentUser.options, {});
    });

    test('blocked storage does not keep the saved choice', function (assert) {
        this.currentUser.options.layout = 'classic';
        Object.defineProperty(this.service, 'sessionStore', {
            value: {
                removeItem() {
                    throw new Error('blocked');
                },
            },
        });

        this.service.forgetClassic();
        assert.strictEqual(this.currentUser.options.layout, 'canvas');
    });

    test('syncShell tells the shell service it is the canvas', function (assert) {
        shellState.reset();
        assert.false(shellState.isCanvas, 'it starts out classic');

        assert.true(this.service.syncShell());
        assert.true(shellState.isCanvas);
    });

    test('a shell service without setLayout is left alone', function (assert) {
        this.owner.register('service:shell', class extends Service {});
        assert.false(this.service.syncShell());
    });

    test('the taskbar workspaces are restored', function (assert) {
        assert.true(this.service.restoreWorkspace());
        assert.strictEqual(this.restores, 1);
    });

    test('a workspace service without restore() is left alone', function (assert) {
        this.owner.register('service:workspace', class extends Service {});
        assert.false(this.service.restoreWorkspace());
    });

    test('a split pane never restores the workspaces', function (assert) {
        assert.false(this.service.isSplitPane, 'the main instance');

        this.owner.register('config:split-pane', { url: '/fleet-ops' }, { instantiate: false });
        assert.true(this.service.isSplitPane);
        assert.false(this.service.restoreWorkspace());
        assert.strictEqual(this.restores, 0);
    });
});
