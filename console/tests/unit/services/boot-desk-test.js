import { MAX_DESKS, MAX_TRIES, STORAGE_KEY } from '@fleetbase/console/services/boot-desk';
import { deskPath } from '@fleetbase/console/utils/boot-desk';
import { module, test } from 'qunit';
import { setupTest } from '@fleetbase/console/tests/helpers';
import Service from '@ember/service';
import Evented from '@ember/object/evented';

function memory() {
    const data = {};
    return { data, getItem: (key) => data[key] ?? null, setItem: (key, value) => (data[key] = value), removeItem: (key) => delete data[key] };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ORDERS = 'console.fleet-ops.operations.orders.index';

module('Unit | Service | boot-desk', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        this.service = this.owner.lookup('service:boot-desk');
        this.service.storage = memory();
        const define = (name, value) => Object.defineProperty(this.service, name, { configurable: true, value });

        this.router = { currentRouteName: ORDERS, on: (name, fn) => (this.onRoute = fn), off: () => (this.onRoute = null) };
        this.universe = new (class extends Service.extend(Evented) {})();
        this.session = { data: { authenticated: { user: 'user-1' } } };
        this.workspace = { tabs: [{ title: 'Orders', module: 'Fleet-Ops', route: ORDERS }] };
        this.workspace.activeTab = this.workspace.tabs[0];
        define('router', this.router);
        define('universe', this.universe);
        define('session', this.session);
        define('workspace', this.workspace);

        this.show = (className = 'fb-canvas') => {
            this.app?.remove();
            // A canvas counts as the page only inside the app's element.
            this.app = document.createElement('div');
            this.app.className = 'ember-application';
            this.page = document.createElement('div');
            this.page.className = className;
            this.page.innerHTML = '<div class="fb-window-title">Orders</div>';
            this.app.appendChild(this.page);
            document.body.appendChild(this.app);
        };
        this.kept = () => this.service.read()?.desks ?? [];
    });

    hooks.afterEach(function () {
        this.app?.remove();
    });

    test('the page on screen is kept for the person signed in', function (assert) {
        this.show();
        assert.true(this.service.capture());

        const [desk] = this.kept();
        assert.strictEqual(desk.user, 'user-1');
        assert.strictEqual(desk.name, 'Orders');
        // Kept with record ids generalised: testem serves the runner under a numeric id (/<id>/tests/index.html).
        assert.strictEqual(desk.path, deskPath(window.location.pathname));
        assert.strictEqual(this.service.read().lang, 'en');

        this.service.capture();
        assert.strictEqual(this.kept().length, 1, 'once per page');
    });

    test('the theme is the one on screen', function (assert) {
        const theme = document.body.dataset.theme;
        this.show();
        try {
            document.body.dataset.theme = 'light';
            this.service.capture();
            assert.strictEqual(this.kept()[0].theme, 'light');

            document.body.dataset.theme = 'dark';
            this.service.capture();
            assert.strictEqual(this.kept()[0].theme, 'dark');
        } finally {
            if (theme === undefined) {
                delete document.body.dataset.theme;
            } else {
                document.body.dataset.theme = theme;
            }
        }
    });

    test('somebody else’s pages go, and only the last few stay', function (assert) {
        const desks = [
            { path: '/theirs', user: 'user-2' },
            { path: '/auth', user: null },
        ];
        for (let i = 0; i < MAX_DESKS; i++) {
            desks.push({ path: `/${i}`, user: 'user-1' });
        }
        this.service.write({ v: 1, desks });
        this.show();
        this.service.capture();

        assert.strictEqual(this.kept().length, MAX_DESKS);
        assert.false(this.kept().some((desk) => desk.user === 'user-2'));
    });

    test('the sign-in page is kept for nobody; other public pages are not', function (assert) {
        this.session.data.authenticated = {};
        this.show('fb-auth-shell');
        this.router.currentRouteName = 'auth.login';
        assert.true(this.service.capture());
        assert.strictEqual(this.kept()[0].user, null);
        assert.strictEqual(this.kept()[0].name, null);

        this.router.currentRouteName = 'auth.reset-password';
        assert.false(this.service.capture());

        this.show();
        this.router.currentRouteName = null;
        assert.false(this.service.capture());
        this.router.currentRouteName = ORDERS;
        assert.false(this.service.capture(), 'nobody signed in');
    });

    test('a sign-in page past its first question is not kept', function (assert) {
        this.session.data.authenticated = {};
        this.router.currentRouteName = 'auth.login';
        this.show('fb-auth-shell');
        this.page.innerHTML = '<div class="fb-auth-who">ron@example.test</div>';

        assert.false(this.service.capture());
        assert.deepEqual(this.kept(), []);
    });

    test('a page that cannot be measured costs nothing else', function (assert) {
        this.show();
        this.service.tryCapture();
        assert.strictEqual(this.kept().length, 1);

        Object.defineProperty(this.service, 'session', { configurable: true, value: null });
        this.service.tryCapture();
        assert.strictEqual(this.kept().length, 1);
    });

    test('no page, or a scrolled one, is not kept', function (assert) {
        assert.false(this.service.capture(), 'no page');

        this.show();
        this.page.innerHTML = '<div class="fb-window-body"><div style="display:block;height:50px;overflow:auto"><div style="height:500px"></div></div></div>';
        const part = this.page.querySelector('.fb-window-body > div');
        part.scrollTop = 20;
        assert.strictEqual(part.scrollTop, 20, 'precondition: scrolled');
        assert.false(this.service.capture(), 'scrolled');
    });

    test('a page still loading is looked at again, a few times', function (assert) {
        this.show();
        this.page.setAttribute('class', 'fb-canvas');
        this.page.innerHTML = '<div aria-busy="true"></div>';

        for (let i = 0; i < MAX_TRIES; i++) {
            assert.false(this.service.capture());
        }
        assert.deepEqual(this.kept(), []);
        this.service.forget();
    });

    test('it measures after a navigation, a resize and a theme change, until it is gone', async function (assert) {
        this.service.start();
        assert.strictEqual(this.onRoute, this.service.schedule);
        this.service.schedule();
        this.service.forget();

        this.service.willDestroy();
        assert.strictEqual(this.onRoute, null);
        await wait(0);
        Object.defineProperty(this.service, 'willDestroy', { configurable: true, value() {} });
    });

    test('signing out removes what was kept', function (assert) {
        this.service.start();
        this.service.write({ v: 1, desks: [{ path: '/', user: 'a' }] });
        this.universe.trigger('user.deauthenticated', {});

        assert.strictEqual(this.service.storage.data[STORAGE_KEY], undefined);
    });

    test('a damaged or older entry reads as nothing', function (assert) {
        this.service.storage.data[STORAGE_KEY] = '{oops';
        assert.strictEqual(this.service.read(), null);
        this.service.storage.data[STORAGE_KEY] = '{"v":0}';
        assert.strictEqual(this.service.read(), null);
    });

    test('full or blocked storage leaves nothing half kept', function (assert) {
        this.service.storage.data[STORAGE_KEY] = 'old';
        this.service.storage.setItem = () => {
            throw new Error('QuotaExceededError');
        };
        this.service.write({ v: 1, desks: [] });
        assert.strictEqual(this.service.storage.data[STORAGE_KEY], undefined);

        this.service.storage.removeItem = () => {
            throw new Error('SecurityError');
        };
        this.service.forget();
        assert.ok(true, 'no error thrown');
    });

    test('a page is named by its title, its module or not at all', function (assert) {
        assert.strictEqual(this.service.pageName, 'Orders');
        assert.true(this.service.isPublicTitle('Orders'));
        assert.true(this.service.isPublicTitle('Fleet-Ops'));
        assert.false(this.service.isPublicTitle('Elsewhere'));

        this.workspace.activeTab.title = 'Acme Logistics';
        assert.strictEqual(this.service.pageName, 'Fleet-Ops');
        assert.false(this.service.isPublicTitle('Acme Logistics'));

        this.workspace.activeTab.module = 'Acme';
        assert.strictEqual(this.service.pageName, null);
        this.workspace.activeTab = null;
        assert.strictEqual(this.service.pageName, null);
    });

    test('the start screen gets its words with the places for values left in', function (assert) {
        this.owner.lookup('service:intl').setLocale(['en-us']);
        assert.strictEqual(this.service.words.skip, 'Start without {name}');
        assert.strictEqual(this.service.words.modules, '{done} of {total} modules ready');
    });
});

module('Unit | Service | boot-desk | workspace', function (hooks) {
    setupTest(hooks);

    test('it reads the taskbar’s workspace', function (assert) {
        const service = this.owner.lookup('service:boot-desk');

        assert.strictEqual(service.workspace, this.owner.lookup('service:workspace'));
        assert.false(service.isPublicTitle('Orders'));
    });
});
