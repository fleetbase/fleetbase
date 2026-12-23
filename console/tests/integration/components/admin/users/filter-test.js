import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, fillIn, triggerEvent, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { captureComponent } from '@fleetbase/console/tests/helpers/capture-component';
import { stubAdminServices } from '@fleetbase/console/tests/helpers/admin-stubs';
import AdminUsersFilterComponent from '@fleetbase/console/components/admin/users/filter';

module('Integration | Component | admin/users/filter', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.captured = captureComponent(this.owner, 'admin/users/filter', AdminUsersFilterComponent);
        this.changes = [];
        this.onChange = (change) => {
            this.changes.push(change);
            this.setProperties(change);
        };
        this.setProperties({ company: null, role: null, twoFactor: null, sort: undefined });
    });

    test('it opens, finds an organization and narrows to it', async function (assert) {
        const stubs = stubAdminServices(this.owner, {});
        stubs.routes['get admin/organizations'] = { organizations: [{ uuid: 'c1', name: 'Acme', extra: true }] };
        await render(hbs`<Admin::Users::Filter @company={{this.company}} @role={{this.role}} @twoFactor={{this.twoFactor}} @sort={{this.sort}} @onChange={{this.onChange}} />`);
        const component = this.captured.instance;

        assert.strictEqual(component.sort, '-created_at');
        assert.strictEqual(component.count, 0);
        assert.dom('[data-test-users-filter-panel]').doesNotExist();
        await click('[data-test-users-filter-trigger]');
        assert.dom('[data-test-users-filter-panel]').exists();
        assert.dom('[data-test-users-filter-clear]').isDisabled();
        assert.dom('[data-test-users-filter-role]').doesNotExist('role and 2FA wait for a server that filters on them');

        await fillIn('[data-test-users-filter-org-search]', 'a');
        assert.deepEqual(component.candidates, []);
        assert.false(component.searched);

        await fillIn('[data-test-users-filter-org-search]', ' ac ');
        assert.deepEqual(stubs.requests.at(-1).data, { query: 'ac', limit: 6 });
        assert.true(component.searched);
        await click('[data-test-users-filter-org="c1"]');
        assert.deepEqual(this.changes.at(-1), { company: { uuid: 'c1', name: 'Acme' }, role: null, twoFactor: null, sort: '-created_at' });
        assert.dom('[data-test-users-filter-company]').containsText('Acme');
        assert.dom('[data-test-users-filter-count]').hasText('1');
        assert.true(component.isOpen, 'picking an organization keeps the filter open');

        await click('[data-test-users-filter-company-clear]');
        assert.strictEqual(this.changes.at(-1).company, null);
        assert.true(component.isOpen, 'and so does clearing it');

        stubs.routes['get admin/organizations'] = {};
        await fillIn('[data-test-users-filter-org-search]', 'zz');
        assert.dom('[data-test-users-filter-panel]').containsText('No organization matches.');
        stubs.routes['get admin/organizations'] = new Error('x');
        component.candidates = [{}];
        await fillIn('[data-test-users-filter-org-search]', 'zzz');
        assert.deepEqual(component.candidates, []);
    });

    test('role, two-factor and order change at once and count; clear resets them', async function (assert) {
        stubAdminServices(this.owner, {});
        await render(
            hbs`<Admin::Users::Filter @company={{this.company}} @role={{this.role}} @twoFactor={{this.twoFactor}} @sort={{this.sort}} @extended={{true}} @onChange={{this.onChange}} />`
        );
        const component = this.captured.instance;

        await click('[data-test-users-filter-trigger]');
        await click('[data-test-users-filter-role="driver"]');
        assert.strictEqual(this.changes.at(-1).role, 'driver');
        assert.dom('[data-test-users-filter-role="driver"]').hasAttribute('aria-pressed', 'true');
        await click('[data-test-users-filter-role="driver"]');
        assert.strictEqual(this.changes.at(-1).role, null, 'choosing the chosen role clears it');
        await click('[data-test-users-filter-role="owner"]');

        await click('[data-test-users-filter-two-factor="off"]');
        assert.strictEqual(this.changes.at(-1).twoFactor, 'off');
        await click('[data-test-users-filter-sort="name"]');
        assert.deepEqual(this.changes.at(-1), { company: null, role: 'owner', twoFactor: 'off', sort: 'name' });
        assert.strictEqual(component.count, 3);

        await click('[data-test-users-filter-clear]');
        assert.deepEqual(this.changes.at(-1), { company: null, role: null, twoFactor: null, sort: '-created_at' });
        assert.strictEqual(component.count, 0);
    });

    test('Escape and focus leaving close it; it works without @onChange', async function (assert) {
        stubAdminServices(this.owner, {});
        await render(hbs`<Admin::Users::Filter />`);
        const component = this.captured.instance;

        await triggerKeyEvent('.console-admin-users-filter', 'keydown', 'Escape');
        assert.false(component.isOpen);
        await click('[data-test-users-filter-trigger]');
        await triggerKeyEvent('.console-admin-users-filter', 'keydown', 'Tab');
        assert.true(component.isOpen);
        await triggerKeyEvent('.console-admin-users-filter', 'keydown', 'Escape');
        assert.false(component.isOpen);

        await triggerEvent('.console-admin-users-filter', 'focusout', { relatedTarget: null });
        assert.false(component.isOpen, 'focus leaving a closed filter leaves it closed');
        await click('[data-test-users-filter-trigger]');
        await triggerEvent('.console-admin-users-filter', 'focusout', { relatedTarget: this.element.querySelector('[data-test-users-filter-sort="name"]') });
        assert.true(component.isOpen);
        await triggerEvent('.console-admin-users-filter', 'focusout', { relatedTarget: null });
        assert.false(component.isOpen);

        component.setSort({ id: 'name' });
        component.clear();
        assert.deepEqual(component.state, { company: null, role: null, twoFactor: null, sort: '-created_at' });
    });
});
