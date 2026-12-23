'use strict';

/** eslint-disable node/no-unpublished-require */
const EmberApp = require('ember-cli/lib/broccoli/ember-app');
const Funnel = require('broccoli-funnel');
const writeFile = require('broccoli-file-creator');
const toBoolean = require('./config/utils/to-boolean');
const intlPolyfillContext = require('./config/intl-polyfill-context');
const assetNames = require('./config/asset-names');
const localeFiles = require('./lib/locale-files');
const adminFile = require('./lib/admin-file');
const iconPacks = require('./lib/icon-packs');

/**
 * Keep ember-intl out of every lazy engine's engine-vendor.js. Without this each engine
 * builds its own copy of ember-intl's addon tree, which holds the console's merged
 * translations for every locale (see @fleetbase/ember-core docs/runtime-engines.md).
 * The helper ships with @fleetbase/ember-core 0.4.3; an older one builds as before.
 */
function dedupeEngineIntl(app) {
    let dedupe;
    try {
        // Not in every @fleetbase/ember-core this console can be built with; the catch handles its absence.
        // eslint-disable-next-line n/no-missing-require
        dedupe = require('@fleetbase/ember-core/lib/dedupe-engine-intl');
    } catch (error) {
        if (error.code !== 'MODULE_NOT_FOUND') {
            throw error;
        }
        console.log('[Fleetbase] ember-intl is not deduplicated in lazy engines: this @fleetbase/ember-core has no lib/dedupe-engine-intl');
        return;
    }

    dedupe(app);
}

module.exports = function (defaults) {
    const toolVersions = assetNames.toolVersions();

    const app = new EmberApp(defaults, {
        storeConfigInMeta: false,

        fingerprint: {
            customHash: assetNames.fingerprint(toolVersions),
            exclude: [
                'leaflet/',
                'leaflet-images/',
                'socketcluster-client.min.js',
                'fleetbase.config.json',
                'extensions.json',
                // Scripts that other scripts load by name. A script is named after its content
                // before the scripts it names are, so a changed one of these would leave the
                // script that loads it under its old name, which browsers keep for a year.
                'libphonenumber/utils.js',
                'joint.min.js',
                'DirectedGraph.min.js',
            ],
        },

        liveReload: {
            options: {
                ignore: ['app/router.js'],
            },
        },

        intl: {
            silent: true,
        },

        autoImport: {
            webpack: {
                output: { hashSalt: toolVersions },
                plugins: [intlPolyfillContext()],
            },
        },

        'ember-simple-auth': {
            useSessionSetupMethod: true,
        },

        babel: {
            // ember-cli-code-coverage does not instrument automatically — the app has to
            // add its babel plugin explicitly. buildBabelPlugin() returns [] unless
            // COVERAGE=true, so normal builds are unaffected.
            plugins: [require.resolve('ember-auto-import/babel-plugin'), ...require('ember-cli-code-coverage').buildBabelPlugin()],
        },
    });

    dedupeEngineIntl(app);
    const withLocaleFiles = localeFiles(app);
    const withAdminFile = adminFile(app);
    const withIconPacks = iconPacks(app);

    let runtimeConfigTree;
    if (toBoolean(process.env.DISABLE_RUNTIME_CONFIG)) {
        runtimeConfigTree = writeFile('fleetbase.config.json', '{}');
    } else {
        runtimeConfigTree = new Funnel('.', {
            files: ['fleetbase.config.json'],
            destDir: '/',
        });
    }

    return withIconPacks(withAdminFile(withLocaleFiles(app.toTree([runtimeConfigTree].filter(Boolean)))));
};
