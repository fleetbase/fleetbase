/* eslint-env node */
'use strict';

const fs = require('fs');
const path = require('path');
const Funnel = require('broccoli-funnel');
const mergeTrees = require('broccoli-merge-trees');
const { addAddresses } = require('../page-meta');

// ember-cli's own, so the file is put together the way the console's is.
// eslint-disable-next-line n/no-missing-require
const concat = require(require.resolve('broccoli-concat', { paths: [require.resolve('ember-cli/lib/broccoli/default-packager')] }));

/**
 * System admin's components are about half of the console's own script, and few people open it.
 * A production build puts them in a script of their own, which `routes/console/admin` loads
 * first (app/utils/admin-file.js). index.html says where it is:
 *
 *     <meta name="fleetbase:admin" content="/assets/@fleetbase/console-admin-0a1b….js">
 *
 * Only the console's own `app/components/admin` moves: what an extension adds under that name
 * stays where it was. Outside System admin nothing may use one of these components.
 */
const META = 'fleetbase:admin';
const COMPONENTS = path.join(__dirname, '..', '..', 'app', 'components', 'admin');

/** The compiled names of the components: a template beside a script is compiled into it. */
function componentModules(directory = COMPONENTS, prefix = '') {
    const modules = fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        if (entry.isDirectory()) {
            return componentModules(path.join(directory, entry.name), `${prefix}${entry.name}/`);
        }
        return /\.(js|hbs)$/.test(entry.name) ? [`${prefix}${entry.name.replace(/\.(js|hbs)$/, '.js')}`] : [];
    });

    return [...new Set(modules)];
}

/**
 * Call after `new EmberApp(…)`. Returns what turns the tree of `app.toTree()` into the build
 * whose page says where the script is.
 *
 * @param {Object} app the EmberApp
 * @return {Function} `(tree) => tree`
 */
module.exports = function adminFile(app) {
    // Tests import the components, and a development build is not downloaded far.
    if (app.env !== 'production') {
        return (tree) => tree;
    }

    const packager = app._defaultPackager;
    const packageApplicationJs = packager?.packageApplicationJs;
    if (typeof packageApplicationJs !== 'function') {
        throw new Error('[admin-file] ember-cli packages the application script in another way than this expects.');
    }

    const outputFile = packager.distPaths.appJsFile.replace(/\.js$/, '-admin.js').replace(/^\//, '');
    const modules = componentModules().map((name) => `${app.name}/components/admin/${name}`);

    packager.packageApplicationJs = function (tree) {
        return mergeTrees([
            packageApplicationJs.call(this, new Funnel(tree, { exclude: modules })),
            concat(new Funnel(tree, { include: modules }), { inputFiles: ['**/*.js'], outputFile, separator: '\n;', sourceMapConfig: { enabled: false } }),
        ]);
    };

    return (tree) => addAddresses(app, tree, META, (address) => address(outputFile));
};
