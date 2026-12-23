import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, triggerEvent, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import AdminOrganizationsMenuComponent from '@fleetbase/console/components/admin/organizations/menu';

const ACTIONS = [
    { id: 'open', label: 'Open sheet', icon: 'eye' },
    { separator: true },
    { id: 'suspend', label: 'Suspend…', icon: 'pause', danger: true, hint: 'now' },
    { id: 'archive', label: 'Archive…', icon: 'box-archive', disabled: true, note: 'Needs PR B' },
];

module('Integration | Component | admin/organizations/menu', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/organizations/menu', AdminOrganizationsMenuComponent);
        this.actions = ACTIONS;
        this.ran = [];
        this.onRun = (item) => this.ran.push(item.id);
    });

    test('the ⋯ menu opens, runs an enabled action and closes', async function (assert) {
        await render(hbs`<Admin::Organizations::Menu @actions={{this.actions}} @onRun={{this.onRun}} @label="Actions for Acme" />`);

        assert.dom('[data-test-admin-menu-trigger]').hasAttribute('aria-label', 'Actions for Acme');
        assert.dom('[role="menu"]').doesNotExist();
        await click('[data-test-admin-menu-trigger]');
        assert.dom('[role="menu"]').exists();
        assert.dom('[role="separator"]').exists();
        assert.dom('[data-test-admin-menu-item="suspend"]').hasClass('is-danger');
        assert.dom('[data-test-admin-menu-item="archive"]').hasAttribute('aria-disabled', 'true');

        await click('[data-test-admin-menu-item="archive"]');
        assert.deepEqual(this.ran, [], 'a disabled action does not run');
        assert.dom('[role="menu"]').exists('and the menu stays open');

        await click('[data-test-admin-menu-item="suspend"]');
        assert.deepEqual(this.ran, ['suspend']);
        assert.dom('[role="menu"]').doesNotExist();

        this.captured.instance.toggle();
        this.captured.instance.close();
        assert.false(this.captured.instance.isOpen);
        this.captured.instance.run(ACTIONS[0]);
        assert.deepEqual(this.ran, ['suspend', 'open'], 'run works without an event');
    });

    test('Escape and focus leaving close it; a button trigger has a label', async function (assert) {
        await render(hbs`<Admin::Organizations::Menu @trigger="button" @actions={{this.actions}} @align="start" />`);
        assert.dom('[data-test-admin-menu-trigger]').hasText('Moderate');
        assert.dom('.console-admin-menu').hasClass('is-start');

        await triggerKeyEvent('.console-admin-menu', 'keydown', 'Escape');
        assert.false(this.captured.instance.isOpen, 'Escape on a closed menu does nothing');

        await click('[data-test-admin-menu-trigger]');
        await triggerKeyEvent('.console-admin-menu', 'keydown', 'Enter');
        assert.true(this.captured.instance.isOpen, 'other keys leave it open');
        await triggerKeyEvent('.console-admin-menu', 'keydown', 'Escape');
        assert.false(this.captured.instance.isOpen);

        await triggerEvent('.console-admin-menu', 'focusout', { relatedTarget: document.body });
        assert.false(this.captured.instance.isOpen, 'focus leaving a closed menu leaves it closed');

        await click('[data-test-admin-menu-trigger]');
        const item = this.element.querySelector('[data-test-admin-menu-item="open"]');
        await triggerEvent('.console-admin-menu', 'focusout', { relatedTarget: item });
        assert.true(this.captured.instance.isOpen, 'focus moving inside keeps it open');
        await triggerEvent('.console-admin-menu', 'focusout', { relatedTarget: document.body });
        assert.false(this.captured.instance.isOpen);

        await click('[data-test-admin-menu-trigger]');
        await click('[data-test-admin-menu-item="open"]');
        assert.false(this.captured.instance.isOpen, 'running without @onRun closes it');

        await render(hbs`<Admin::Organizations::Menu @trigger="button" @text="More" @actions={{this.actions}} />`);
        assert.dom('[data-test-admin-menu-trigger]').hasText('More');
    });
});
