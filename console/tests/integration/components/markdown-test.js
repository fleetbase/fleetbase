import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | markdown', function (hooks) {
    setupRenderingTest(hooks);

    test('it draws nothing without a text', async function (assert) {
        await render(hbs`<Markdown @text={{this.text}} data-test-text />`);
        assert.dom('[data-test-text]').doesNotExist();

        this.set('text', '  ');
        assert.dom('[data-test-text]').doesNotExist();
    });

    test('it draws the text as elements', async function (assert) {
        this.set('text', 'By signing up you **agree** to our _own_ [terms](https://example.com/terms).\nRates apply.\n\n- One\n- Two\n\n1. Three');
        await render(hbs`<Markdown @text={{this.text}} data-test-text />`);

        assert.dom('[data-test-text] p').exists({ count: 1 });
        assert.dom('[data-test-text] p').includesText('By signing up you agree to our own terms.', 'the spaces between are kept');
        assert.dom('[data-test-text] p strong').hasText('agree');
        assert.dom('[data-test-text] p em').hasText('own');
        assert.dom('[data-test-text] p br').exists({ count: 1 });
        assert.dom('[data-test-text] ul li').exists({ count: 2 });
        assert.dom('[data-test-text] ol li').hasText('Three');

        assert.dom('[data-test-text] a').hasAttribute('href', 'https://example.com/terms');
        assert.dom('[data-test-text] a').hasAttribute('target', '_blank', 'the form that is half filled in stays open');
        assert.dom('[data-test-text] a').hasAttribute('rel', 'noopener noreferrer');
    });

    test('nothing in the text becomes a script or an unsafe link', async function (assert) {
        this.set('text', '<script>window.pwned = 1</script><img src=x onerror="window.pwned = 1">[Click](javascript:window.pwned=1) \\<img src=x onerror=window.pwned=1\\>');
        await render(hbs`<Markdown @text={{this.text}} data-test-text />`);

        assert.dom('[data-test-text] script, [data-test-text] img, [data-test-text] a').doesNotExist();
        assert.dom('[data-test-text]').hasText('Click <img src=x onerror=window.pwned=1>', 'an escaped tag is only its characters');
        assert.strictEqual(window.pwned, undefined);
    });
});
