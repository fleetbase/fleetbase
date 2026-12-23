import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, select } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | modals/leave-organization', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.chosen = [];
        this.organization = {
            name: 'Acme',
            users: [
                { id: 'user_2', name: 'Mia Tan' },
                { id: 'user_3', name: 'Ben Ong' },
            ],
        };
        this.selectNewOwner = (id) => this.chosen.push(id);
    });

    const TEMPLATE = hbs`<Modals::LeaveOrganization @modalIsOpened={{true}} @options={{this.options}} />`;

    test('a member is told what leaving means', async function (assert) {
        this.options = { organization: this.organization };
        await render(TEMPLATE);

        assert.dom('.console-leave-org').hasText('You lose its orders and settings at once. An administrator can invite you again.');
        assert.dom('.console-leave-org select').doesNotExist('no new owner is needed');
    });

    test('an owner who leaves gives it to someone first', async function (assert) {
        this.options = { needsOwner: true, leave: true, newOwnerId: null, organization: this.organization, selectNewOwner: this.selectNewOwner };
        await render(TEMPLATE);

        assert.dom('.console-leave-org').includesText('You own Acme. Give it to someone before you leave.');
        assert.dom('.console-leave-org .is-hint').doesNotExist();
        assert.dom('.console-leave-org select').hasAttribute('aria-label', 'New owner').includesText('Select a member');

        await select('.console-leave-org select', 'user_3');
        assert.deepEqual(this.chosen, ['user_3']);
    });

    test('an owner who stays is told they become a member', async function (assert) {
        this.options = { needsOwner: true, leave: false, newOwnerId: null, organization: this.organization, selectNewOwner: this.selectNewOwner };
        await render(TEMPLATE);

        assert.dom('.console-leave-org').doesNotIncludeText('before you leave');
        assert.dom('.console-leave-org select').exists();
        assert.dom('.console-leave-org .is-hint').hasText('They become the owner. You stay a member.');
    });
});
