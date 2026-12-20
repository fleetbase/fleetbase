'use strict';

const { createHash } = require('node:crypto');
const path = require('node:path');

/**
 * Names for the build's scripts that browsers may keep for a year (nginx.conf, .s3deploy.yml).
 *
 * ember-cli names a script after its content before minifying it, and webpack names a chunk
 * after the modules in it. Upgrading one of the tools below can therefore change a script and
 * leave its name. A browser would then pair its old copy with the checksum in the new
 * index.html and refuse to run it. So the names also depend on the versions of these tools.
 *
 * These are the console's own dependencies; the minifiers they bring are found from there.
 */
const TOOLS = ['ember-cli-terser', 'ember-auto-import', 'webpack'];
const MINIFIER = /terser|minimizer|mini-css/;

function versions(name, from) {
    const file = require.resolve(`${name}/package.json`, { paths: [from] });
    const { version, dependencies = {} } = require(file);
    const minifiers = Object.keys(dependencies).filter((dependency) => MINIFIER.test(dependency));

    return [`${name}@${version}`, ...minifiers.sort().flatMap((dependency) => versions(dependency, path.dirname(file)))];
}

const toolVersions = () => TOOLS.flatMap((name) => versions(name, __dirname)).join(' ');

/** For `fingerprint.customHash`: styles and images are named after they reach their final content. */
function fingerprint(tools) {
    return (content, file) => {
        const hash = createHash('md5');
        if (file?.endsWith('.js')) {
            hash.update(tools);
        }

        return hash.update(content).digest('hex');
    };
}

module.exports = { fingerprint, toolVersions };
