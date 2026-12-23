/* eslint-env node */
'use strict';

const writeFile = require('broccoli-file-creator');
const mergeTrees = require('broccoli-merge-trees');
const { addAddresses } = require('../page-meta');
const startIcons = require('./start-icons');

/**
 * The console has every free Font Awesome icon, since a record or an extension may name any of
 * them: 1,800 drawings, of which a quarter is used by the interface itself. A production build
 * starts with those and downloads the whole packs once the first page is there
 * (app/utils/icon-packs.js). index.html says where they are:
 *
 *     <meta name="fleetbase:icons" content='{"free-solid-svg-icons":"/assets/icons-…js", …}'>
 *
 * Until then every other icon is known by its names and its width, with nothing drawn: it takes
 * its room and is drawn when its pack arrives. A name that does not exist is reported as ever.
 *
 * `@fortawesome/free-solid-svg-icons`, the pack as a module, is then one the console loads on
 * use: an extension that imports it waits for it (ember-core's docs/runtime-engines.md).
 */
const META = 'fleetbase:icons';
const START = 'vendor/fleetbase-start-icons.js';
const LIBRARY = 'vendor/autoLibrary.js';

const outputFile = (pack) => `assets/icons-${pack.replace(/^free-|-svg-icons$/g, '')}.js`;

/** Registers the icons to start with, as the addon's autoLibrary.js does whole packs. */
function startScript(packs) {
    const icons = Object.values(packs).flatMap(({ icons, start }) =>
        icons.map((icon) => {
            const [width, height, aliases, unicode, path] = icon.icon;
            return [icon.prefix, icon.iconName, width, height, aliases, unicode, start.has(icon) ? path : ''];
        })
    );

    return `(function () {
    var icons = ${JSON.stringify(icons)}.map(function (i) {
        return { prefix: i[0], iconName: i[1], icon: i.slice(2) };
    });
    var library = require('@fortawesome/fontawesome-svg-core').library;
    library.add.apply(library, icons);
})();
${Object.keys(packs)
    .map((pack) => `define('_eai_dyn_@fortawesome/${pack}', [], function () { return require('@fleetbase/console/utils/icon-packs').default.loadPack('${pack}'); });`)
    .join('\n')}
`;
}

/**
 * Call after `new EmberApp(…)`. Returns what turns the tree of `app.toTree()` into the build
 * whose page says where the packs are.
 *
 * @param {Object} app the EmberApp
 * @return {Function} `(tree) => tree`
 */
module.exports = function iconPacks(app) {
    if (app.env !== 'production') {
        return (tree) => tree;
    }

    const packager = app._defaultPackager;
    const vendor = app._scriptOutputFiles?.[packager?.distPaths?.vendorJsFile];
    const packs = Object.fromEntries(Object.entries(startIcons()).filter(([, { isWhole }]) => !isWhole));
    const moved = Object.keys(packs).map((pack) => `vendor/${pack}.js`);
    if (!vendor || ![...moved, LIBRARY].every((file) => vendor.includes(file))) {
        throw new Error('[icon-packs] @fortawesome/ember-fontawesome adds its icons in another way than this expects.');
    }

    // The library script registers every pack at once, so one that stays whole does here.
    const stays = Object.keys(startIcons()).filter((pack) => !(pack in packs));
    const script = `${stays.map((pack) => `(function (icons) { delete icons['default']; require('@fortawesome/fontawesome-svg-core').library.add(icons); })(require('@fortawesome/${pack}'));\n`).join('')}${startScript(packs)}`;

    vendor.splice(0, vendor.length, ...vendor.filter((file) => !moved.includes(file)).map((file) => (file === LIBRARY ? START : file)));
    Object.keys(packs).forEach((pack) => app.import(`vendor/${pack}.js`, { outputFile: outputFile(pack) }));

    const packageVendorJs = packager.packageVendorJs;
    packager.packageVendorJs = function (tree) {
        return packageVendorJs.call(this, mergeTrees([tree, writeFile(START, script)]));
    };

    return (tree) => addAddresses(app, tree, META, (address) => JSON.stringify(Object.fromEntries(Object.keys(packs).map((pack) => [pack, address(outputFile(pack))]))));
};
