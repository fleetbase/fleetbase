import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Component from '@glimmer/component';
import { setComponentTemplate } from '@ember/component';

module('Integration | Component | onboarding/shell', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.owner.lookup('service:intl').setLocale('en-us');
        this.owner.register(
            'component:test-onboarding-step',
            setComponentTemplate(hbs`<p class="test-onboarding-step">{{@context.email}} {{@orchestrator.current.id}} {{@brand.name}}</p>`, class extends Component {})
        );

        this.context = { email: 'ron@fleetbase.io' };
        this.orchestrator = { current: { id: 'signup' } };
        this.brand = { name: 'CityOps', icon_url: '/images/icon.png' };
    });

    test('the current step is in the card of the signed-out shell', async function (assert) {
        await render(hbs`<Onboarding::Shell @currentStepComponent="test-onboarding-step" @context={{this.context}} @orchestrator={{this.orchestrator}} @brand={{this.brand}} />`);

        assert.dom('[data-test-auth-card]').hasAttribute('aria-label', 'Create your account');
        assert.dom('[data-test-auth-card] .test-onboarding-step').hasText('ron@fleetbase.io signup CityOps', 'the step gets what it needs');
        assert.dom('[data-test-auth-brand] img').exists();
    });

    test('without a step the card is empty', async function (assert) {
        await render(hbs`<Onboarding::Shell @brand={{this.brand}} />`);

        assert.dom('[data-test-auth-card]').hasText('');
    });
});
