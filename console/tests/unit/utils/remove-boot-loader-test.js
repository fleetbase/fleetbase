import removeBootLoader, { HANDOVER_LIMIT, keepBootLoader } from '@fleetbase/console/utils/remove-boot-loader';
import { module, test } from 'qunit';
import { settled as appSettled } from '@ember/test-helpers';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

module('Unit | Utility | remove-boot-loader', function (hooks) {
    hooks.beforeEach(function () {
        this.boot = window.fleetbaseBoot;
        this.addLoader = () => {
            const element = document.createElement('div');
            element.id = 'boot-loader';
            document.body.appendChild(element);
            return element;
        };
        this.draw = () => {
            this.left = 0;
            window.fleetbaseBoot = {
                drawn: true,
                leave: () => {
                    this.left++;
                    document.getElementById('boot-loader')?.remove();
                },
            };
            return this.addLoader();
        };
        this.addPage = () => {
            this.page = document.createElement('div');
            this.page.className = 'fb-auth-card';
            this.page.textContent = 'Sign in';
            document.body.appendChild(this.page);
        };
    });

    hooks.afterEach(async function () {
        keepBootLoader();
        document.getElementById('boot-loader')?.remove();
        this.page?.remove();
        window.fleetbaseBoot = this.boot;
        await appSettled();
    });

    test('removes the plain #boot-loader at once', function (assert) {
        window.fleetbaseBoot = undefined;
        this.addLoader();

        removeBootLoader();

        assert.strictEqual(document.getElementById('boot-loader'), null, 'boot loader removed');
    });

    test('does nothing (and does not throw) when there is no boot loader', function (assert) {
        assert.strictEqual(document.getElementById('boot-loader'), null);
        removeBootLoader();
        assert.ok(true, 'no error thrown');
    });

    test('a drawn start screen stays until the page is there and has stopped changing size', async function (assert) {
        this.draw();
        removeBootLoader();
        await wait(100);
        assert.strictEqual(this.left, 0, 'no page yet');

        this.addPage();
        for (let height = 100; height <= 400; height += 50) {
            this.page.style.height = `${height}px`;
            await wait(20);
        }
        assert.strictEqual(this.left, 0, 'still growing');

        await wait(200);
        assert.strictEqual(this.left, 1, 'left once');
    });

    test('it does not wait longer than its limit', async function (assert) {
        this.draw();
        removeBootLoader({ settled: new Promise(() => {}) });
        await wait(HANDOVER_LIMIT + 150);

        assert.strictEqual(this.left, 1);
    });

    test('before any page has opened there is no limit, and an error keeps it', async function (assert) {
        this.draw();
        removeBootLoader({ opened: new Promise(() => {}) });
        await wait(HANDOVER_LIMIT + 150);
        assert.strictEqual(this.left, 0, 'waits for a page');

        assert.true(keepBootLoader(), 'the error belongs on the start screen');
        this.addPage();
        await wait(200);
        assert.strictEqual(this.left, 0, 'and it stays');
    });

    test('a page that asks for itself ends that wait; its errors are its own', async function (assert) {
        this.draw();
        removeBootLoader({ opened: new Promise(() => {}) });
        removeBootLoader();
        assert.false(keepBootLoader());

        this.addPage();
        await wait(250);
        assert.strictEqual(this.left, 1);
    });
});
