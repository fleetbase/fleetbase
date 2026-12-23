/* eslint-env node */
'use strict';

const fs = require('fs');
const path = require('path');

/**
 * The icons the console and its installed extensions name in their code: those the first
 * download carries. Every other icon comes right after the start (lib/icon-packs), so a name
 * this misses, because it is put together or stored in a record, is drawn a moment later.
 *
 * Any quoted word that is an icon's name counts, which takes a few too many in: `"home"` may
 * be a route. For the brands, whose names are ordinary words less often and whose drawings are
 * larger, the line has to say `fab` as well. Imports by name (`faTruck`) always count.
 *
 * A pack that something here imports as a whole stays whole.
 */
const PACKS = { 'free-solid-svg-icons': 'fas', 'free-brands-svg-icons': 'fab' };
const ROOT = path.join(__dirname, '..', '..');
const SOURCES = ['addon', 'app'];

/** A pack's exports, its icons, and the icon behind every name one goes by. */
function readPack(pack) {
    const exports = require(`@fortawesome/${pack}`);
    // An alias is the same icon again.
    const icons = [...new Set(Object.values(exports[exports.prefix]))];
    const names = {};
    for (const icon of icons) {
        // The other aliases are code points.
        for (const name of [icon.iconName, ...icon.icon[2].filter((alias) => typeof alias === 'string')]) {
            names[name] = icon;
        }
    }

    return { exports, icons, names };
}

/** The console and the packages it is built with that are part of the interface. */
function packages() {
    const { dependencies = {}, devDependencies = {} } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const roots = Object.keys({ ...dependencies, ...devDependencies })
        .map((name) => path.join(ROOT, 'node_modules', name))
        .filter((root) => {
            try {
                const { name, keywords = [], fleetbase } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
                return name.startsWith('@fleetbase/') || Boolean(fleetbase) || keywords.some((keyword) => /^(fleetbase-extension|ember-engine)$/.test(keyword));
            } catch {
                return false;
            }
        });

    return [ROOT, ...roots];
}

function* sourceFiles(directory) {
    if (!fs.existsSync(directory)) {
        return;
    }
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            yield* sourceFiles(file);
        } else if (/\.(js|ts|gjs|gts|hbs)$/.test(entry.name)) {
            yield file;
        }
    }
}

let found = null;

/**
 * @return {Object<String, {icons: Array, start: Set, isWhole: Boolean}>} by pack: its icons,
 *     those to start with, and whether the pack has to stay as it is
 */
function startIcons() {
    if (found) {
        return found;
    }

    const packs = Object.keys(PACKS).map((pack) => ({ pack, prefix: PACKS[pack], ...readPack(pack), start: new Set(), isWhole: false }));
    for (const root of packages()) {
        for (const directory of SOURCES) {
            for (const file of sourceFiles(path.join(root, directory))) {
                const source = fs.readFileSync(file, 'utf8');
                for (const pack of packs) {
                    pack.isWhole ||= new RegExp(`(from|import|import\\(|require\\()\\s*['"]@fortawesome/${pack.pack}['"]`).test(source);
                }
                for (const line of source.split('\n')) {
                    for (const { prefix, names, exports, start } of packs) {
                        for (const [, name] of line.matchAll(/\b(fa[A-Z0-9]\w*)\b/g)) {
                            if (exports[name]) {
                                start.add(exports[name]);
                            }
                        }
                        if (prefix === 'fas' || /\bfab\b/.test(line)) {
                            for (const [, name] of line.matchAll(/["'`](?:fa-)?([a-z0-9]+(?:-[a-z0-9]+)*)["'`]/g)) {
                                if (Object.hasOwn(names, name)) {
                                    start.add(names[name]);
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    found = Object.fromEntries(packs.map(({ pack, icons, start, isWhole }) => [pack, { icons, start, isWhole }]));
    return found;
}

module.exports = startIcons;
