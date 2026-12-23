/* eslint-env node */
'use strict';

const fs = require('fs');
const path = require('path');

/**
 * The start screen: what the console draws while it loads (see README.md).
 *
 * It is written into index.html itself, so it paints with the first response instead of
 * after the style files. `app/index.html` places the two parts with
 * `content-for "boot-head"` and `content-for "boot-screen"`.
 */
const FILES = {
    'boot-head': (config) =>
        `<style id="boot-css">${css('boot-screen.css')}</style>\n<script>${bootConfig(config)}\n${js('boot-requests.js')}</script>\n<script>${js('boot-head.js')}</script>`,
    'boot-screen': () => `<script>${js('boot-screen.js')}</script>`,
};

// Read whenever index.html is built. While `ember serve` runs, save app/index.html to see an edit.
function read(file) {
    return fs.readFileSync(path.join(__dirname, file), 'utf8');
}

/** Where the API is, for boot-requests.js: the console's own settings are in a script that is still downloading. */
function bootConfig({ environment, API = {}, APP = {} }) {
    const settings = {
        host: API.host,
        namespace: API.namespace,
        version: APP.version,
        disableRuntimeConfig: APP.disableRuntimeConfig,
        isProduction: environment === 'production',
    };
    return `window.fleetbaseBootConfig = ${JSON.stringify(settings).replace(/</g, '\\u003c')};`;
}

/** Drops comments and indentation. The sources keep `//` comments on lines of their own. */
function js(file) {
    return read(file)
        .replace(/^\s*\/\*[\s\S]*?\*\/\s*$/gm, '')
        .replace(/^\s*\/\/.*$/gm, '')
        .replace(/^\s+/gm, '')
        .trim();
}

function css(file) {
    return read(file)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\s+/g, ' ')
        .replace(/\s*([{};,])\s*/g, '$1')
        .replace(/;}/g, '}')
        .trim();
}

module.exports = {
    contentFor(type, config = {}) {
        return Object.prototype.hasOwnProperty.call(FILES, type) ? FILES[type](config) : null;
    },
};
