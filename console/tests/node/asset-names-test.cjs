'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const { fingerprint, toolVersions } = require('../../config/asset-names');

test('the versions of every tool that runs after naming are found', () => {
    const tools = toolVersions();

    for (const name of ['ember-cli-terser', 'ember-auto-import', 'webpack']) {
        assert.match(tools, new RegExp(`(^| )${name}@\\d`));
    }
    // ember-cli's minifier and webpack's, each with the terser it uses
    assert.ok(tools.match(/ terser@\d/g).length >= 2, tools);
});

test('a script gets a new name when its content or a tool changes', () => {
    const name = fingerprint('terser@1')('content', '/dist/vendor.js');

    assert.match(name, /^[0-9a-f]{32}$/);
    assert.equal(fingerprint('terser@1')('content', '/dist/vendor.js'), name);
    assert.notEqual(fingerprint('terser@1')('other', '/dist/vendor.js'), name);
    assert.notEqual(fingerprint('terser@2')('content', '/dist/vendor.js'), name);
});

test('other files are named after their content alone', () => {
    const md5 = createHash('md5').update('content').digest('hex');

    assert.equal(fingerprint('terser@1')(Buffer.from('content'), '/dist/vendor.css'), md5);
    assert.equal(fingerprint('terser@1')('content'), md5);
});
