import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click, findAll } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | onboarding/shell', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.owner.lookup('service:intl').setLocale('en-us');
        this.transitions = [];
        // Only the transition is stubbed: other components on the page read the real router.
        this.owner.lookup('service:router').transitionTo = (route) => this.transitions.push(route);

        const signup = { id: 'signup', titleKey: 'onboard.steps.signup.title', descriptionKey: 'onboard.steps.signup.description' };
        const verify = { id: 'verify-email', titleKey: 'onboard.steps.verify-email.title' };
        const extra = { id: 'connect', title: 'Connect', description: 'Payments' };
        const hidden = { id: 'internal' };
        this.orchestrator = { flow: { steps: [signup, verify, hidden, extra] }, current: verify };
        this.brand = { icon_url: '/images/icon.png' };
    });

    test('the rail lists the titled steps, done up to the current one', async function (assert) {
        await render(hbs`<Onboarding::Shell @orchestrator={{this.orchestrator}} @brand={{this.brand}} />`);

        const steps = findAll('.fb-onboard-step');
        assert.deepEqual(
            steps.map((step) => step.querySelector('strong').textContent.trim()),
            ['Your account', 'Verify your email', 'Connect'],
            'untitled steps stay out of the rail'
        );
        assert.dom(steps[0]).hasClass('is-done');
        assert.dom(steps[0]).includesText('You and your organization');
        assert.dom(steps[1]).hasClass('is-current');
        assert.dom(steps[2]).hasClass('is-todo').includesText('Payments');
        assert.dom('[data-test-onboard-brand]').hasText('Set up Fleetbase');
    });

    test('Save & exit returns to sign in', async function (assert) {
        await render(hbs`<Onboarding::Shell @orchestrator={{this.orchestrator}} @brand={{this.brand}} />`);
        await click('[data-test-onboard-exit]');

        assert.deepEqual(this.transitions, ['auth.login']);
    });

    test('without a flow there is no rail', async function (assert) {
        await render(hbs`<Onboarding::Shell @brand={{this.brand}} />`);

        assert.dom('[data-test-onboard-rail]').doesNotExist();
        assert.dom('[data-test-onboard-main]').exists();
    });
});
