/* eslint-env node */
'use strict';

const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const mergeTrees = require('broccoli-merge-trees');

// Not a dependency of the console itself; broccoli-funnel, which is, is built with it.
// eslint-disable-next-line n/no-missing-require
const Plugin = require(require.resolve('broccoli-plugin', { paths: [require.resolve('broccoli-funnel')] }));

/**
 * The console ships with English and downloads any other language when it is chosen.
 *
 * ember-intl builds the merged translations of the console and every extension, all languages,
 * into vendor.js. This keeps English there and writes each other language as a script of its
 * own, named after its content like the rest of the build's files, so it is compressed and
 * kept by browsers as they are. index.html says where each one is:
 *
 *     <meta name="fleetbase:locales" content='{"de-de":"/assets/locales/de-de-0a1b….js"}'>
 *
 * `ember-intl/translations` still lists every language, the others without strings.
 * app/utils/locale-files.js loads the files and app/services/intl.js uses them.
 */
const BUNDLED_LOCALE = 'en-us';
const META = 'fleetbase:locales';
const PAGES = ['index.html', 'tests/index.html'];

/** ember-intl's merged translations, a file per locale, with the strings of English only. */
class BundledLocales extends Plugin {
    constructor(translations) {
        super([translations], { annotation: 'Locale files: bundled' });
    }

    build() {
        const [input] = this.inputPaths;
        for (const locale of fs.readdirSync(input)) {
            const source = locale === BUNDLED_LOCALE ? fs.readFileSync(path.join(input, locale), 'utf8') : '{}';
            fs.writeFileSync(path.join(this.outputPath, locale), source);
        }
    }
}

/** A script per other locale, and the pages of the build with their addresses. */
class LocaleFiles extends Plugin {
    constructor(build, translations, { rootURL }) {
        super([build, translations], { annotation: 'Locale files: downloaded' });
        this.rootURL = rootURL;
    }

    build() {
        const [build, translations] = this.inputPaths;
        const directory = path.join(this.outputPath, 'assets', 'locales');
        const addresses = {};

        fs.mkdirSync(directory, { recursive: true });
        for (const locale of fs.readdirSync(translations).sort()) {
            if (locale === BUNDLED_LOCALE) {
                continue;
            }

            const source = localeScript(locale, fs.readFileSync(path.join(translations, locale), 'utf8'));
            const file = `${locale}-${createHash('md5').update(source).digest('hex')}.js`;
            fs.writeFileSync(path.join(directory, file), source);
            addresses[locale] = `${this.rootURL}assets/locales/${file}`;
        }

        for (const page of PAGES) {
            const source = path.join(build, page);
            if (fs.existsSync(source)) {
                const target = path.join(this.outputPath, page);
                fs.mkdirSync(path.dirname(target), { recursive: true });
                fs.writeFileSync(target, withAddresses(fs.readFileSync(source, 'utf8'), addresses));
            }
        }
    }
}

/** JSON.parse of a string: browsers read that faster than an object literal of this size. */
function localeScript(locale, json) {
    return `(window.fleetbaseLocales=window.fleetbaseLocales||{})[${JSON.stringify(locale)}]=JSON.parse(${JSON.stringify(json)});\n`;
}

/**
 * Right after the charset, which has to be among a page's first 1024 bytes, and so before the
 * script of lib/boot-screen, which starts the download of the language in use from it.
 */
function withAddresses(html, addresses) {
    const content = JSON.stringify(addresses).replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/</g, '&lt;');
    const anchor = /<meta charset[^>]*>/i.test(html) ? /<meta charset[^>]*>/i : /<head>/i;
    return html.replace(anchor, (tag) => `${tag}\n    <meta name="${META}" content='${content}'>`);
}

/**
 * Call after `new EmberApp(…)`. Returns what turns the tree of `app.toTree()` into the build
 * with the locale files.
 *
 * @param {Object} app the EmberApp
 * @return {Function} `(tree) => tree`
 */
module.exports = function localeFiles(app) {
    let translations = null;
    const seen = new Set();

    const visit = (parent) => {
        for (const addon of parent.addons ?? []) {
            if (seen.has(addon)) {
                continue;
            }
            seen.add(addon);

            // Any of them may be the one whose tree ember-cli builds: they share a cache key.
            if (addon.name === 'ember-intl') {
                const generate = addon.generateTranslationTree;
                addon.generateTranslationTree = function (...args) {
                    const merged = generate.apply(this, args);
                    translations ??= merged;
                    return new BundledLocales(merged);
                };
            }

            visit(addon);
        }
    };
    visit(app.project);

    return (tree) => {
        if (!translations) {
            throw new Error('[locale-files] ember-intl built no translations: has `generateTranslationTree` changed, or `publicOnly` been turned on?');
        }

        const { rootURL = '/' } = app.project.config(app.env);
        return mergeTrees([tree, new LocaleFiles(tree, translations, { rootURL })], { overwrite: true });
    };
};
module.exports.localeScript = localeScript;
module.exports.withAddresses = withAddresses;
