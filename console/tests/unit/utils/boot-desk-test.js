import { anchorOf, deskElement, deskPath, isDeskBusy, isGeneralTitle, measureDesk } from '@fleetbase/console/utils/boot-desk';
import { module, test } from 'qunit';

const BOX = 0;
const BAR = 1;
const LABEL = 2;
const ICON = 3;
const BLOCK = 4;
const IMAGE = 5;

module('Unit | Utility | boot-desk', function (hooks) {
    hooks.beforeEach(function () {
        this.addPage = (html, className = '') => {
            this.root = document.createElement('div');
            this.root.className = className;
            this.root.innerHTML = html;
            document.body.appendChild(this.root);
            return this.root;
        };
        this.window = (html, style = '') => this.addPage(`<div class="fb-window is-framed" style="position:fixed;top:60px;left:0;width:400px;height:300px;${style}">${html}</div>`);
        this.bar = (html, name = 'fb-top-bar') => this.addPage(`<div class="${name}" style="position:fixed;top:0;left:0;width:300px;height:60px">${html}</div>`);
        this.items = (options) => measureDesk({ root: this.root, ...options }).groups[0].items;
        this.kinds = (options) => this.items(options).map((item) => item[0]);
    });

    hooks.afterEach(function () {
        this.root?.remove();
    });

    test('only titles made of the route’s own words are kept', function (assert) {
        const orders = 'console.fleet-ops.operations.orders.index';

        assert.true(isGeneralTitle('Orders', orders));
        assert.true(isGeneralTitle('Orders · Table', orders));
        assert.true(isGeneralTitle('Fleet-Ops', orders, 'Fleet-Ops'));
        assert.false(isGeneralTitle('FLE9816226298SG', orders), 'a tracking number');
        assert.false(isGeneralTitle('Order 12', orders), 'a number');
        assert.false(isGeneralTitle('Acme Logistics', orders), 'a name');
        assert.false(isGeneralTitle('Acme Orders', orders), 'a name beside a general word');
        assert.false(isGeneralTitle('', orders));
        assert.false(isGeneralTitle(undefined, undefined));
    });

    test('a page is kept under its address without the record it shows', function (assert) {
        assert.strictEqual(deskPath('/fleet-ops/order_eqskozqiep'), '/fleet-ops/:id');
        assert.strictEqual(deskPath('/iam/users/1f0c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b/'), '/iam/users/:id');
        assert.strictEqual(deskPath('/ledger/invoices/42'), '/ledger/invoices/:id');
        assert.strictEqual(deskPath('/fleet-ops/new'), '/fleet-ops/new', 'a page’s own name');
        assert.strictEqual(deskPath('/fleet-ops/work-orders'), '/fleet-ops/work-orders');
        assert.strictEqual(deskPath('/'), '/');
    });

    test('a bar keeps to the nearest edge', function (assert) {
        assert.strictEqual(anchorOf(12, 200, 1440), 'start');
        assert.strictEqual(anchorOf(1100, 328, 1440), 'end');
        assert.strictEqual(anchorOf(520, 400, 1440), 'center');
        assert.strictEqual(anchorOf(40, 1360, 1440), 'both');
    });

    test('a page is measured without its records, numbers or field values', function (assert) {
        this.addPage(`
            <div class="fb-top-bar" style="position:fixed;top:0;right:0;width:200px;height:40px">
                <span class="fb-top-bar-search-label">Search</span>
            </div>
            <div class="fb-window is-framed" style="position:fixed;top:60px;left:0;width:400px;height:200px;background:#fff">
                <b class="fb-window-title">Acme Logistics</b>
                <p>FLE9816226298SG</p>
                <input value="secret@example.test">
                <img src="https://example.test/driver.png" width="20" height="20">
                <span style="background:rgb(200, 20, 20)">Late</span>
            </div>`);

        const desk = measureDesk({ root: this.root });
        const text = JSON.stringify(desk);

        assert.strictEqual(desk.groups.length, 2);
        assert.true(desk.groups.find((group) => group.chrome).shared);
        assert.true(text.includes('Search'), 'the interface’s own words');
        for (const secret of ['Acme', 'FLE98', 'secret@', 'driver.png', 'Late', 'rgb(200, 20, 20)']) {
            assert.false(text.includes(secret), secret);
        }
    });

    test('a title is text when it names the page', function (assert) {
        this.window('<b class="fb-window-title">Orders</b>');

        const [item] = this.items({ isPublicTitle: (title) => title === 'Orders' });
        assert.strictEqual(item[0], LABEL);
        assert.strictEqual(item[6], 'Orders');
        assert.deepEqual(this.kinds(), [BAR], 'not without somebody to say so');
    });

    test('a word on a part drawn grey is a bar', function (assert) {
        this.window('<div class="fb-phone-tab-label" style="position:static;background:rgb(20, 60, 220);width:200px;height:40px">Sign in</div>');

        assert.deepEqual(this.kinds(), [BOX, BAR]);
    });

    test('a number is never text, wherever it stands', function (assert) {
        this.bar('<div class="fb-view-switch-views"><span>60</span></div>');

        assert.deepEqual(this.kinds(), [BAR]);
    });

    test('text outside its part is left out, and text on several lines is several bars', function (assert) {
        this.window(`
            <div style="position:relative;height:40px;overflow:hidden">
                <p style="position:absolute;top:80px;margin:0">Below the edge</p>
                <div style="position:absolute;top:90px;height:20px;overflow:hidden">Inside a part below the edge</div>
                <label class="fb-view-switch-views" style="position:absolute;top:80px">Map</label>
            </div>
            <p style="width:60px;margin:0">several words wrapped</p>`);

        const kinds = this.kinds();
        assert.true(kinds.length >= 2);
        assert.true(kinds.every((kind) => kind === BAR));
    });

    test('what is hidden, over the page or of the moment is left out', function (assert) {
        this.window(`
            <p style="display:none">No</p>
            <p style="visibility:hidden">No</p>
            <p style="opacity:0">No</p>
            <div role="dialog">No</div>
            <!-- no -->
            <div style="display:contents"></div>`);

        assert.deepEqual(this.items(), []);
    });

    test('boxes keep surfaces and lines; a status colour becomes grey', function (assert) {
        this.window(`
            <div style="height:40px;background:rgb(255, 255, 255)"></div>
            <div style="height:40px;border-bottom:1px solid rgb(220, 220, 220)"></div>
            <div style="height:40px;background:rgb(200, 20, 20);border:1px solid rgb(200, 20, 20);box-shadow:0 0 4px rgb(200, 20, 20)"></div>
            <div style="height:40px;box-shadow:rgb(0, 0, 0) 0px 0px 4px 0px"></div>
            <div style="height:40px;background:color(srgb 1 0 0)"></div>
            <div style="height:40px;border:1px solid rgba(0, 0, 0, 0)"></div>
            <button style="all:unset;display:block;width:20px;height:20px;background:rgb(240, 240, 240)">x</button>`);

        const desk = measureDesk({ root: this.root });
        assert.deepEqual(
            desk.groups[0].items.map((item) => item[0]),
            [BOX, BOX, BOX, BOX, BOX, BOX],
            'a small control is its outline only'
        );
        assert.strictEqual(desk.looks[0][0], 'rgb(255, 255, 255)');
        assert.strictEqual(desk.looks[1][1], '0px 0px 1px 0px');
        assert.strictEqual(desk.looks[2][0], 'var(--boot-block)');
        assert.strictEqual(desk.looks[2][2], 'var(--boot-border)');
        assert.strictEqual(desk.looks[2][4], 'none');
        assert.notStrictEqual(desk.looks[3][4], 'none');
        assert.strictEqual(desk.looks[4][0], 'var(--boot-block)');
    });

    test('a surface mixed with transparency is a surface; a pale status tint is not', function (assert) {
        this.window(`
            <div style="height:40px;background:color(srgb 1 1 1 / 0.97)"></div>
            <div style="height:40px;background:color(srgb 0.06 0.09 0.16)"></div>
            <div style="height:40px;background:rgb(220, 252, 231)"></div>
            <div style="height:40px;background:rgb(15, 23, 42)"></div>
            <div style="height:40px;border-radius:3px;background:oklch(0.9 0 0)"></div>`);

        const fills = measureDesk({ root: this.root }).looks.map((look) => look[0]);
        assert.deepEqual(fills, ['color(srgb 1 1 1 / 0.97)', 'color(srgb 0.06 0.09 0.16)', 'var(--boot-block)', 'rgb(15, 23, 42)', 'var(--boot-block)']);
    });

    test('the module’s menu is drawn with the bars, with its own words and not its counts', function (assert) {
        this.addPage(`
            <style>.fb-dock-flyout > * { animation: none !important }</style>
            <section class="fb-dock-flyout" style="position:fixed;top:60px;left:70px;width:270px;height:500px;background:rgb(255, 255, 255)">
                <strong class="fb-dock-flyout-title">Fleet-Ops</strong>
                <button class="fb-dock-flyout-page"><span class="fb-dock-flyout-page-title">Orders</span><span>62</span></button>
                <p>Alexandra PM</p>
            </section>
            <nav class="fb-settings-rail" hidden></nav>`);

        const menu = measureDesk({ root: this.root }).groups.find((group) => group.menu);
        assert.true(menu.chrome);
        assert.false(menu.shared, 'another module’s menu has other pages');
        const text = JSON.stringify(menu);
        assert.true(text.includes('Fleet-Ops') && text.includes('Orders'));
        assert.false(text.includes('62') || text.includes('Alexandra'));
    });

    test('a sheet over the page is a part of its own, above it', function (assert) {
        this.addPage(`
            <div class="fb-window is-framed" style="position:fixed;top:0;left:0;width:600px;height:400px">
                <p>Page</p>
                <section class="fb-sheet is-right" role="dialog" style="position:fixed;top:60px;left:700px;width:300px;height:400px;display:block;animation:none;background:rgb(255, 255, 255)">
                    <b>FLE9816226298SG</b><div role="dialog">A dialog in it</div>
                </section>
                <section class="fb-sheet is-hidden" role="dialog" style="position:fixed;top:0;left:0;width:10px;height:10px"></section>
            </div>`);

        const groups = measureDesk({ root: this.root }).groups;
        assert.deepEqual(
            groups.map((group) => [group.x, group.w]),
            [
                [0, 600],
                [700, 300],
            ]
        );
        assert.deepEqual(
            groups[0].items.map((item) => item[0]),
            [BAR],
            'the window leaves the sheet out'
        );
        assert.deepEqual(
            groups[1].items.map((item) => item[0]),
            [BOX, BAR],
            'its record is a bar, a dialog in it is left out'
        );
    });

    test('icons of the bars are kept, others are blocks or nothing', function (assert) {
        const icon = '<svg viewBox="0 0 10 10" width="20" height="20"><path d="M0 0h10v10z"/><path/></svg>';
        this.bar(`${icon}${icon}<svg width="20" height="20"></svg><svg viewBox="0 0 9 9" width="80" height="20"><path d="M0 0"/></svg><svg width="0" height="0"></svg>`);

        const desk = measureDesk({ root: this.root });
        const items = desk.groups.find((group) => group.chrome).items;
        assert.deepEqual(
            items.map((item) => item[0]),
            [ICON, ICON, BLOCK]
        );
        assert.deepEqual(desk.icons, [['0 0 10 10', 'M0 0h10v10z']], 'the same icon once');

        this.root.remove();
        this.window(icon);
        assert.deepEqual(this.items(), []);
    });

    test('only the console’s own mark keeps its picture', async function (assert) {
        const source = `${window.location.origin}/favicon.ico?boot`;
        const picture = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
        this.bar(`
            <span class="fb-context-bar-logo"><img src="${source}" width="20" height="20"><img src="${picture}" width="20" height="20"></span>
            <img src="${source}" width="20" height="20"><canvas width="20" height="20"></canvas><img src="${picture}" style="display:block;width:0;height:0">`);

        // The browser picks an image's source a moment after it is added.
        await new Promise((resolve) => setTimeout(resolve, 50));
        const items = measureDesk({ root: this.root }).groups.find((group) => group.chrome).items;
        assert.deepEqual(
            items.map((item) => item[0]),
            [IMAGE, BLOCK, BLOCK, BLOCK]
        );
        assert.strictEqual(items[0][5], source);
    });

    test('a long page stops at a limit', function (assert) {
        this.window('<i style="display:inline-block;width:40px;height:40px;background:#fff"></i>'.repeat(900), 'height:100%;width:100%;top:0;font-size:0;line-height:0');
        this.root.querySelectorAll('i').forEach((element) => (element.style.width = '36px'));

        assert.true(this.items().length <= 700);
    });

    test('a page without windows is measured itself, and one out of sight gives nothing', function (assert) {
        this.addPage('<p>Plain</p>');
        assert.deepEqual(this.kinds(), [BAR]);

        this.root.remove();
        this.window('<p>Away</p>', 'left:-900px');
        assert.deepEqual(measureDesk({ root: this.root }).groups, []);
    });

    test('a scrolled page is not measured', function (assert) {
        this.window('<div class="fb-window-body" style="height:100px;overflow:auto"><div style="height:900px"></div></div>');
        this.root.querySelector('.fb-window-body').scrollTop = 50;

        assert.strictEqual(measureDesk({ root: this.root }), null);
        assert.strictEqual(measureDesk({ root: null }), null);
        assert.strictEqual(measureDesk(), null, 'no page on screen');
    });

    test('a scrolled sheet is not measured', function (assert) {
        this.addPage(
            '<section class="fb-sheet" style="position:fixed;top:0;left:0;width:200px;display:block;animation:none"><div style="height:100px;overflow:auto"><div style="height:900px"></div></div></section>'
        );
        this.root.querySelector('.fb-sheet > div').scrollTop = 50;

        assert.strictEqual(measureDesk({ root: this.root }), null);
    });

    test('the ground is the dot grid, the map’s colour or the page’s own', function (assert) {
        const ground = (html) => {
            this.root?.remove();
            this.addPage(html).style.backgroundColor = 'rgb(1, 2, 3)';
            return measureDesk({ root: this.root }).ground;
        };

        assert.deepEqual(ground(''), ['rgb(1, 2, 3)']);
        assert.deepEqual(ground('<div class="leaflet-container" style="background:rgb(9, 9, 9)"></div>'), ['rgb(9, 9, 9)']);
        assert.deepEqual(ground('<div class="leaflet-container" style="background:transparent"></div>'), ['rgb(1, 2, 3)']);

        const dots = 'background-image:radial-gradient(rgb(5, 5, 5) 1px, rgba(0, 0, 0, 0) 1px);background-size:22px 22px';
        const transparent = ground(`<div class="fb-canvas-dot-grid" style="background-color:rgba(0, 0, 0, 0);${dots}"></div>`);
        assert.strictEqual(transparent[0], 'rgb(1, 2, 3)');
        assert.true(transparent[1].startsWith('radial-gradient('));
        assert.strictEqual(transparent[2], '22px 22px');
        assert.strictEqual(ground(`<div class="fb-canvas-dot-grid" style="background-color:rgb(7, 7, 7);${dots}"></div>`)[0], 'rgb(7, 7, 7)');
    });

    test('the ground of a signed-out page is its own', function (assert) {
        this.addPage('', 'fb-auth-shell').style.cssText = 'background-color:rgb(3, 3, 3);background-image:radial-gradient(rgb(5, 5, 5) 1px, rgba(0, 0, 0, 0) 1px);background-size:22px 22px';

        const { ground } = measureDesk({ root: this.root });
        assert.strictEqual(ground[0], 'rgb(3, 3, 3)');
        assert.true(ground[1].startsWith('radial-gradient('));
        assert.strictEqual(ground[2], '22px 22px');
    });

    test('signed out, the logo, the card and the dots keep to the middle; the rest to its edge', function (assert) {
        const part = (name, width, place) => `<div class="${name}" style="position:fixed;box-sizing:border-box;left:0;width:${width}px;height:20px;padding:0;${place}"></div>`;
        this.addPage(
            part('fb-auth-brand', 44, 'top:10px') +
                part('fb-auth-card', 200, 'top:40px') +
                part('fb-auth-steps', 72, 'top:70px') +
                part('fb-auth-tools', 120, 'top:10px') +
                part('fb-auth-footer', 160, 'top:auto;bottom:0'),
            'fb-auth-shell'
        );

        const anchors = Object.fromEntries(measureDesk({ root: this.root }).groups.map((group) => [group.w, group.ay]));
        assert.deepEqual(anchors, { 44: 'c', 200: 'c', 72: 'c', 120: 't', 160: 'b' });
    });

    test('a signed-out page is busy until its logo is there', function (assert) {
        this.addPage('<div class="fb-auth-brand"></div>', 'fb-auth-shell');
        assert.true(isDeskBusy(this.root));

        this.root.querySelector('.fb-auth-brand').innerHTML = '<img>';
        assert.false(isDeskBusy(this.root));
    });

    test('a page is busy while something loads, covers it or moves', function (assert) {
        this.window('<p>Page</p>');
        assert.false(isDeskBusy(this.root));

        this.root.querySelector('p').setAttribute('aria-busy', 'true');
        assert.true(isDeskBusy(this.root));
        this.root.querySelector('p').removeAttribute('aria-busy');

        const animation = this.root.querySelector('.fb-window').animate([{ opacity: 0 }, { opacity: 1 }], 10000);
        assert.true(isDeskBusy(this.root));
        animation.cancel();

        const inner = this.root.querySelector('p').animate([{ opacity: 0 }, { opacity: 1 }], 10000);
        assert.true(isDeskBusy(this.root), 'a menu or sheet opening in it');
        inner.cancel();

        const marker = this.root.querySelector('p').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1000, iterations: Infinity });
        assert.false(isDeskBusy(this.root), 'a marker that keeps pulsing');
        marker.cancel();

        this.root.insertAdjacentHTML('beforeend', '<div class="overloader"></div>');
        assert.true(isDeskBusy(this.root));
    });

    test('it finds the page on screen', function (assert) {
        const page = document.createElement('div');
        page.innerHTML = '<main class="fb-auth-shell"></main>';

        assert.strictEqual(deskElement(page).className, 'fb-auth-shell');
        assert.strictEqual(deskElement(document.createElement('div')), null);
    });
});
