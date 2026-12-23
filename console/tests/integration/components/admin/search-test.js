import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, fillIn, focus, blur, triggerKeyEvent, triggerEvent, click, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminSearchComponent from '@fleetbase/console/components/admin/search';

const RESULTS = [
    { page: { id: 'users' }, label: 'Users', path: 'People › Users', icon: 'users' },
    { page: { id: 'services' }, section: 'aws', label: 'AWS', path: 'Platform › Services › AWS', icon: 'cloud' },
    { page: { id: 'storage' }, label: 'Storage', path: 'Platform › Storage', icon: 'hard-drive' },
];

module('Integration | Component | admin/search', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.opened = [];
        this.queries = [];
        this.results = RESULTS;

        class AdminNavigationStub extends Service {
            search(query) {
                context.queries.push(query);
                return context.results;
            }
            open(page, query) {
                context.opened.push([page.id, query]);
            }
        }
        this.owner.register('service:admin-navigation', AdminNavigationStub);
        this.owner.setupRouter();

        const captured = captureComponent(this.owner, 'admin/search', AdminSearchComponent);
        this.build = async () => {
            await render(hbs`<Admin::Search /><textarea data-test-elsewhere></textarea>`);
            return captured.instance;
        };
    });

    test('typing opens the results; the arrows move through them and Enter opens one', async function (assert) {
        const component = await this.build();
        const input = '[data-test-admin-search-input]';

        assert.dom('[data-test-admin-search-results]').doesNotExist('closed until there is a query');
        await focus(input);
        await fillIn(input, 'a');
        assert.dom('[data-test-admin-search]').hasClass('is-open');
        assert.dom('[data-test-admin-search-results]').containsText('Pages and settings matching “a” · 3');
        assert.dom('[data-test-admin-search-result="0"]').hasAttribute('aria-selected', 'true');

        await triggerKeyEvent(input, 'keydown', 'ArrowDown');
        await triggerKeyEvent(input, 'keydown', 'ArrowDown');
        await triggerKeyEvent(input, 'keydown', 'ArrowDown');
        assert.strictEqual(component.activeIndex, 0, 'down wraps past the last result');
        await triggerKeyEvent(input, 'keydown', 'ArrowUp');
        assert.strictEqual(component.activeIndex, 2, 'up wraps to the last');
        await triggerKeyEvent(input, 'keydown', 'ArrowUp');
        assert.dom('[data-test-admin-search-result="1"]').hasClass('is-active');

        await triggerKeyEvent(input, 'keydown', 'Enter');
        assert.deepEqual(this.opened, [['services', { section: 'aws' }]], 'Enter opens the page on its section');
        assert.strictEqual(component.query, '');
        assert.false(component.focused);
    });

    test('a result is chosen by click; mousedown keeps the focus in the field', async function (assert) {
        await this.build();
        const input = '[data-test-admin-search-input]';

        await focus(input);
        await fillIn(input, 'users');
        let prevented = false;
        const result = this.element.querySelector('[data-test-admin-search-result="0"]');
        result.addEventListener('mousedown', (e) => (prevented = e.defaultPrevented));
        result.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        assert.true(prevented, 'mousedown on a result is held back');

        await click('[data-test-admin-search-result="0"]');
        assert.deepEqual(this.opened, [['users', {}]], 'a page without a section opens on its own');
        assert.dom('[data-test-admin-search-results]').doesNotExist();
    });

    test('no match says so; keys without results do nothing; Escape clears', async function (assert) {
        this.results = [];
        const component = await this.build();
        const input = '[data-test-admin-search-input]';

        await focus(input);
        await fillIn(input, 'zzz');
        assert.dom('[data-test-admin-search-results]').containsText('No admin page or setting matches “zzz”.');
        assert.dom('[data-test-admin-search-results]').containsText('Organizations named “zzz”');

        await triggerKeyEvent(input, 'keydown', 'ArrowDown');
        await triggerKeyEvent(input, 'keydown', 'ArrowUp');
        await triggerKeyEvent(input, 'keydown', 'Enter');
        await triggerKeyEvent(input, 'keydown', 'Tab');
        assert.strictEqual(component.activeIndex, 0);
        assert.deepEqual(this.opened, []);
        assert.strictEqual(component.query, 'zzz', 'other keys leave the query');

        await triggerKeyEvent(input, 'keydown', 'Escape');
        assert.strictEqual(component.query, '');
        assert.dom('[data-test-admin-search-results]').doesNotExist();
    });

    test('focus leaving the search closes it, focus moving inside it does not', async function (assert) {
        const component = await this.build();
        const input = '[data-test-admin-search-input]';

        await focus(input);
        await fillIn(input, 'a');
        const result = this.element.querySelector('[data-test-admin-search-result="0"]');
        await triggerEvent(input, 'focusout', { relatedTarget: result });
        assert.true(component.focused, 'focus on a result keeps it open');

        await blur(input);
        await triggerEvent(input, 'focusout', { relatedTarget: null });
        assert.false(component.focused);
        await settled();
        assert.dom('[data-test-admin-search-results]').doesNotExist();
    });

    test('"/" focuses the search from anywhere but a text field', async function (assert) {
        await this.build();
        const input = this.element.querySelector('[data-test-admin-search-input]');
        const send = (target, init) => {
            const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
            target.dispatchEvent(event);
            return event;
        };

        assert.false(send(document.body, { key: 'a' }).defaultPrevented, 'another key is ignored');
        assert.false(send(document.body, { key: '/', metaKey: true }).defaultPrevented, 'with ⌘ it is ignored');
        assert.false(send(document.body, { key: '/', ctrlKey: true }).defaultPrevented, 'with ctrl it is ignored');
        assert.false(send(document.body, { key: '/', altKey: true }).defaultPrevented, 'with alt it is ignored');
        assert.false(send(this.element.querySelector('[data-test-elsewhere]'), { key: '/' }).defaultPrevented, 'typed into a text field it is left alone');
        assert.notStrictEqual(document.activeElement, input);

        assert.true(send(document.body, { key: '/' }).defaultPrevented);
        assert.strictEqual(document.activeElement, input, 'the search has the focus');
    });

    test('the "/" listener goes away with the component', async function (assert) {
        this.set('show', true);
        const captured = captureComponent(this.owner, 'admin/search', AdminSearchComponent);
        await render(hbs`{{#if this.show}}<Admin::Search />{{/if}}`);
        const component = captured.instance;
        this.set('show', false);
        await settled();

        let focused = false;
        Object.defineProperty(component, 'onDocumentKeydown', { configurable: true, value: () => (focused = true) });
        const event = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true });
        document.body.dispatchEvent(event);
        assert.false(event.defaultPrevented, 'nothing answers "/" once it is gone');
        assert.false(focused);
    });
});
