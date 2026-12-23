import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | admin/pill', function (hooks) {
    setupRenderingTest(hooks);

    test('it renders its tone, its dot and what it yields', async function (assert) {
        await render(hbs`<Admin::Pill @tone="ok" @dot={{true}} data-test-pill>Configured</Admin::Pill>`);

        assert.dom('[data-test-pill]').hasClass('console-admin-pill').hasClass('is-ok').hasText('Configured');
        assert.dom('[data-test-pill] .console-admin-pill-dot').exists();
    });

    test('without a tone or a dot it is a plain pill', async function (assert) {
        await render(hbs`<Admin::Pill data-test-pill>Off</Admin::Pill>`);

        assert.deepEqual([...this.element.querySelector('[data-test-pill]').classList], ['console-admin-pill'], 'no tone class');
        assert.dom('[data-test-pill] .console-admin-pill-dot').doesNotExist();
    });
});
