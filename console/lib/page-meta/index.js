/* eslint-env node */
'use strict';

const fs = require('fs');
const path = require('path');
const mergeTrees = require('broccoli-merge-trees');

// Not a dependency of the console itself; broccoli-funnel, which is, is built with it.
// eslint-disable-next-line n/no-missing-require
const Plugin = require(require.resolve('broccoli-plugin', { paths: [require.resolve('broccoli-funnel')] }));

const escape = (value) => value.replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/</g, '&lt;');

/**
 * Adds a meta tag to a page of the finished build, for what is only known then: the addresses
 * of files named after their content. A script that named them would have to change its own
 * name with them.
 *
 * Right after the charset, which has to be among a page's first 1024 bytes, and so before the
 * scripts of lib/boot-screen, which read them.
 */
function addMeta(html, name, content) {
    const anchor = /<meta charset[^>]*>/i.test(html) ? /<meta charset[^>]*>/i : /<head>/i;
    return html.replace(anchor, (tag) => `${tag}\n    <meta name="${name}" content='${escape(content)}'>`);
}

/** Adds a meta tag with the final addresses of files, given by the names they had before they were fingerprinted. */
class FileAddresses extends Plugin {
    constructor(build, { meta, rootURL, content }) {
        super([build], { annotation: `Page meta: ${meta}` });
        Object.assign(this, { meta, rootURL, content });
    }

    build() {
        const [build] = this.inputPaths;
        const address = (file) => {
            const { dir, name, ext } = path.posix.parse(file);
            const found = fs.readdirSync(path.join(build, dir)).filter((entry) => entry.replace(/-[0-9a-f]{32}(?=\.\w+$)/, '') === `${name}${ext}`);
            if (found.length !== 1) {
                throw new Error(`[page-meta] expected one ${file} in the build, found ${found.length}`);
            }
            return `${this.rootURL}${dir}/${found[0]}`;
        };

        const html = fs.readFileSync(path.join(build, 'index.html'), 'utf8');
        fs.writeFileSync(path.join(this.outputPath, 'index.html'), addMeta(html, this.meta, this.content(address)));
    }
}

/**
 * @param {Object} app the EmberApp
 * @param {BroccoliTree} tree the finished build
 * @param {String} meta the tag's name
 * @param {Function} content gets `(file) => address`, returns the tag's content
 * @return {BroccoliTree} the build, with the tag in index.html
 */
function addAddresses(app, tree, meta, content) {
    const { rootURL = '/' } = app.project.config(app.env);
    return mergeTrees([tree, new FileAddresses(tree, { meta, rootURL, content })], { overwrite: true });
}

module.exports = { Plugin, addMeta, addAddresses };
