import { setupApplicationTest as upstreamSetupApplicationTest, setupRenderingTest as upstreamSetupRenderingTest, setupTest as upstreamSetupTest } from 'ember-qunit';
import { _resetStorages } from 'ember-local-storage/helpers/storage';
import { setupWindowMock } from 'ember-window-mock/test-support';
import { shellState } from '@fleetbase/ember-ui/services/shell';

// This file exists to provide wrappers around ember-qunit's
// test setup functions. This way, you can easily extend the setup that is
// needed per test type.

/**
 * ember-local-storage's storageFor() memoizes each bucket in a module-level cache, so a
 * bucket is built inside whichever test container touches it first and is then reused by
 * every later container — outliving its owner. Several core services read through it
 * (current-user, app-cache, fetch), so without this reset state leaks between tests and
 * touching the stale object throws "Cannot create a new tag ... after it has been
 * destroyed" — a global error that aborts the whole run.
 */
function setupLocalStorageIsolation(hooks) {
    hooks.beforeEach(function () {
        _resetStorages();
        window.localStorage.clear();
    });

    hooks.afterEach(function () {
        _resetStorages();
        window.localStorage.clear();
    });
}

/**
 * An extension can create a service while the console boots (Fleet-Ops looks up the workspace,
 * which holds fetch), before a test registers its stub. Registering over a service that already
 * exists changes nothing: the container keeps handing out the first one. So a service registered
 * by a test drops the instance made at boot.
 */
function setupServiceStubs(hooks) {
    hooks.beforeEach(function () {
        const { owner } = this;
        const register = owner.register;
        owner.register = function (fullName, ...args) {
            if (String(fullName).startsWith('service:')) {
                owner.unregister(fullName);
            }
            return register.call(owner, fullName, ...args);
        };
    });
}

/**
 * App code imports `window` from ember-window-mock, which outside tests is the raw global
 * and inside them is a proxy. That proxy passes straight through to the real window until
 * setupWindowMock() installs the mocking handler — so without this, window.location.reload()
 * would reload the test runner. It is applied to every test type rather than per module so
 * no caller has to remember. The handler is reset after each test.
 */
function setupApplicationTest(hooks, options) {
    // The shell's state is shared by every console on the page, and a test's console is torn down
    // before its canvas can count itself out, so the next one would start as if a canvas were on screen.
    hooks.beforeEach(() => shellState.reset());
    upstreamSetupApplicationTest(hooks, options);
    setupLocalStorageIsolation(hooks);
    setupWindowMock(hooks);

    // Additional setup for application tests can be done here.
    //
    // For example, if you need an authenticated session for each
    // application test, you could do:
    //
    // hooks.beforeEach(async function () {
    //   await authenticateSession(); // ember-simple-auth
    // });
    //
    // This is also a good place to call test setup functions coming
    // from other addons:
    //
    // setupIntl(hooks); // ember-intl
    // setupMirage(hooks); // ember-cli-mirage
}

function setupRenderingTest(hooks, options) {
    upstreamSetupRenderingTest(hooks, options);
    setupServiceStubs(hooks);
    setupLocalStorageIsolation(hooks);
    setupWindowMock(hooks);

    // Additional setup for rendering tests can be done here.
}

function setupTest(hooks, options) {
    upstreamSetupTest(hooks, options);
    setupServiceStubs(hooks);
    setupLocalStorageIsolation(hooks);
    setupWindowMock(hooks);

    // Additional setup for unit tests can be done here.
}

export { setupApplicationTest, setupRenderingTest, setupTest };
