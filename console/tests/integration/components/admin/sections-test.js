import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Component from '@glimmer/component';
import { setComponentTemplate } from '@ember/component';

class ExtensionSectionComponent extends Component {}
setComponentTemplate(hbs`<p data-test-extension-section>{{@context.name}} {{if @inSection "in section"}} {{@registry}}</p>`, ExtensionSectionComponent);

const REGISTRY = 'console:admin:platform:services';

module('Integration | Component | admin/sections', function (hooks) {
    setupRenderingTest(hooks);

    test('it renders the sections extensions registered into the slot, with the context', async function (assert) {
        const registryService = this.owner.lookup('service:universe/registry-service');
        registryService.createRegistries([REGISTRY]);
        registryService.registerRenderableComponent(REGISTRY, ExtensionSectionComponent);
        this.context = { name: 'Acme' };

        await render(hbs`<Admin::Sections @registry="console:admin:platform:services" @context={{this.context}} />`);

        assert.dom(`[data-test-admin-sections="${REGISTRY}"]`).exists();
        assert.dom('[data-test-admin-section]').exists({ count: 1 });
        assert.dom('[data-test-extension-section]').hasText(`Acme in section ${REGISTRY}`);
    });

    test('it renders nothing when no extension registered a section', async function (assert) {
        await render(hbs`<Admin::Sections @registry="console:admin:platform:empty" />`);

        assert.dom('[data-test-admin-sections]').doesNotExist();
    });

    test('a registry that answers nothing counts as empty', async function (assert) {
        const registryService = this.owner.lookup('service:universe/registry-service');
        Object.defineProperty(registryService, 'getRenderableComponents', { configurable: true, value: () => undefined });

        await render(hbs`<Admin::Sections @registry="console:admin:platform:none" />`);

        assert.dom('[data-test-admin-sections]').doesNotExist();
    });
});
