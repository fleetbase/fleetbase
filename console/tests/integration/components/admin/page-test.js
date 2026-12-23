import { module, test } from 'qunit';
import { setupRenderingTest } from '@fleetbase/console/tests/helpers';
import { render, click } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | admin/page', function (hooks) {
    setupRenderingTest(hooks);

    test('it renders the title, the description, the actions and the body, without tabs', async function (assert) {
        await render(hbs`
            <Admin::Page @title="Overview" @description="Health and figures">
                <:actions><button type="button" data-test-action>Run</button></:actions>
                <:default as |tab|><p data-test-body>{{if tab tab "no tab"}}</p></:default>
            </Admin::Page>
        `);

        assert.dom('[data-test-admin-page-title]').hasText('Overview');
        const heading = this.element.querySelector('[data-test-admin-page-title]');
        assert.dom('section').hasAttribute('aria-labelledby', heading.id, 'the section is labelled by its heading');
        assert.dom('.console-admin-view-description').hasText('Health and figures');
        assert.dom('[data-test-action]').exists();
        assert.dom('[data-test-admin-tabs]').doesNotExist();
        assert.dom('[data-test-body]').hasText('no tab', 'without tabs there is no current tab');
    });

    test('the current tab is the one asked for, else the first; choosing one reports it', async function (assert) {
        this.tabs = [
            { id: 'general', label: 'General' },
            { id: 'failed', label: 'Failed', count: 3 },
        ];
        this.tab = 'failed';
        this.chosen = [];
        this.onTab = (id) => this.chosen.push(id);

        await render(hbs`
            <Admin::Page @title="Jobs" @tabs={{this.tabs}} @tab={{this.tab}} @onTab={{this.onTab}} as |tab|>
                <p data-test-body>{{tab}}</p>
            </Admin::Page>
        `);

        assert.dom('[data-test-body]').hasText('failed');
        assert.dom('[data-test-admin-tab="failed"]').hasClass('is-active').hasAttribute('aria-current', 'page');
        assert.dom('[data-test-admin-tab="failed"] .console-admin-tab-count').hasText('3');
        assert.dom('[data-test-admin-tab="general"] .console-admin-tab-count').doesNotExist();

        this.set('tab', 'missing');
        assert.dom('[data-test-body]').hasText('general', 'an unknown tab falls back to the first');

        await click('[data-test-admin-tab="failed"]');
        assert.deepEqual(this.chosen, ['failed']);
    });

    test('choosing a tab without @onTab does nothing', async function (assert) {
        this.tabs = [{ id: 'general', label: 'General' }];
        await render(hbs`<Admin::Page @title="Jobs" @tabs={{this.tabs}} />`);

        await click('[data-test-admin-tab="general"]');
        assert.dom('[data-test-admin-tab="general"]').hasClass('is-active');
    });

    test('it renders a footer block when given one', async function (assert) {
        await render(hbs`
            <Admin::Page @title="Jobs">
                <:footer><p data-test-footer>Footer</p></:footer>
            </Admin::Page>
        `);

        assert.dom('[data-test-footer]').exists();
    });
});
