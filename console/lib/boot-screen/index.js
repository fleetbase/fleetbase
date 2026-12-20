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
    'boot-head': () => `<style id="boot-css">${css('boot-screen.css')}</style>\n<script>${js('boot-head.js')}</script>`,
    'boot-screen': () => `<script>${js('boot-screen.js')}</script>`,
};

// Read whenever index.html is built. While `ember serve` runs, save app/index.html to see an edit.
function read(file) {
    return fs.readFileSync(path.join(__dirname, file), 'utf8');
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
    contentFor(type) {
        return Object.prototype.hasOwnProperty.call(FILES, type) ? FILES[type]() : null;
    },
};
