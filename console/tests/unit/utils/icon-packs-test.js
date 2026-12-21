import { module, test } from 'qunit';
import { setupRenderingTest } from 'ember-qunit';
import { render, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { library } from '@fortawesome/fontawesome-svg-core';
import FaIcon from '@fortawesome/ember-fontawesome/components/fa-icon';
import { IconPacks, drawWhenArrived } from '@fleetbase/console/utils/icon-packs';

const page = (packs) => ({ querySelector: () => (packs ? { content: JSON.stringify(packs) } : null) });
const drawing = { prefix: 'fas', iconName: 'test-late', icon: [640, 512, ['test-later'], 'f000', 'M0 0h9'] };
// As loader.js hands over a pack.
const pack = { faTestLate: drawing };
pack.default = pack;

module('Unit | Utility | icon-packs', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.getter = Object.getOwnPropertyDescriptor(FaIcon.prototype, 'abstractIcon');
        library.add({ ...drawing, icon: [640, 512, ['test-later'], 'f000', ''] });
    });

    hooks.afterEach(function () {
        Object.defineProperty(FaIcon.prototype, 'abstractIcon', this.getter);
    });

    test('a build with every icon in it has nothing to download', function (assert) {
        assert.true(new IconPacks({ doc: page(null) }).isComplete);
    });

    test('a late icon takes its room, asks for its pack and is drawn when that is there', async function (assert) {
        const loaded = [];
        let arrive;
        const packs = new IconPacks({
            doc: page({ solid: '/assets/icons-solid.js' }),
            load: (url) => {
                loaded.push(url);
                return new Promise((resolve) => (arrive = resolve));
            },
            find: () => pack,
        });
        drawWhenArrived(FaIcon, packs);

        await render(hbs`<FaIcon @icon='test-late' /><FaIcon @icon='test-later' class='alias' />`);
        assert.dom('svg').exists({ count: 2 });
        assert.dom('svg').hasAttribute('viewBox', '0 0 640 512');
        assert.dom('svg path').hasAttribute('d', '');
        assert.deepEqual(loaded, ['/assets/icons-solid.js'], 'asked for once');

        arrive();
        await packs.loadPack('solid');
        await settled();
        assert.dom('svg path').hasAttribute('d', 'M0 0h9');
        assert.dom('svg.alias path').hasAttribute('d', 'M0 0h9', 'by its other name');
        assert.true(packs.isComplete);
    });

    test('a pack that could not be downloaded is asked for again when the connection is back', async function (assert) {
        let tries = 0;
        const packs = new IconPacks({
            doc: page({ solid: '/assets/icons-solid.js' }),
            load: () => (++tries === 1 ? Promise.reject(new Error('offline')) : Promise.resolve()),
            find: () => pack,
        });

        await packs.loadAll();
        assert.false(packs.isComplete);

        window.dispatchEvent(new Event('online'));
        await packs.loadPack('solid');
        assert.strictEqual(tries, 2);
        assert.true(packs.isComplete);
    });
});
