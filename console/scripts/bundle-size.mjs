#!/usr/bin/env node
// Compares the download sizes of a production build with the recorded ones
// (console/bundle-size.json) and looks for libraries that are shipped twice.
//
// Sizes are brotli at its best quality, what the console is served with, counted the way a
// browser loads the build:
//   first load      every script and stylesheet index.html names
//   each extension  every file of its bundle in the asset manifest
//
// It fails when a size has grown by more than 3 %, when something is duplicated that the
// recorded list does not have, or when a script with a hash in its name loads another one by
// its hashed name (see `fingerprint.exclude` in ember-cli-build.js). To accept a change, record it and commit the result:
//   node scripts/bundle-size.mjs dist --update
// A pull request labelled `bundle-size-accepted` passes without that (see console.yml).
//
// Usage:
//   node scripts/bundle-size.mjs <dist> [--budget <file>] [--update] [--report <file.md>]

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { brotli, COMPRESSED } from './brotli-assets.mjs';
import { HASHED, stableName } from './hashed-assets.mjs';

export const TOLERANCE = 0.03;
export const FIRST_LOAD = 'First load';

// Text that occurs once in every copy of a library, for copies that end up inside larger files.
const LIBRARIES = {
    'Font Awesome solid icons': /iconName:\s*["']wheat-awn-circle-exclamation["']/g,
    'Font Awesome brand icons': /iconName:\s*["']github-alt["']/g,
};

const sum = (values) => values.reduce((total, value) => total + value, 0);

/** The local scripts and stylesheets index.html loads, and the bundles of its asset manifest. */
export function readBuild(dist) {
    const file = join(dist, 'index.html');
    if (!existsSync(file)) {
        throw new Error(`${dist} is not a console build: it has no index.html`);
    }

    const html = readFileSync(file, 'utf8');
    const local = (uri) => /^\/(?!\/)/.test(uri) && /\.(js|css)$/.test(uri);
    const tags = [...html.matchAll(/<script[^>]+src="([^"]+)"/g), ...html.matchAll(/<link[^>]+href="([^"]+)"/g)];
    const groups = { [FIRST_LOAD]: [...new Set(tags.map((tag) => tag[1]).filter(local))] };

    const manifest = html.match(/<meta name="[^"]*\/config\/asset-manifest" content="([^"]+)"/);
    if (!manifest) {
        throw new Error('index.html has no asset manifest');
    }
    const { bundles } = JSON.parse(decodeURIComponent(manifest[1]));
    for (const name of Object.keys(bundles).sort()) {
        groups[name] = bundles[name].assets.map((asset) => asset.uri).filter(local);
    }

    return groups;
}

/** Webpack numbers its chunks anew in every build, so they are counted together. */
const displayName = (uri) => (/\/chunk\./.test(uri) ? stableName(uri).replace(/\/chunk\.[^/]+\./, '/chunk.*.') : stableName(uri));

async function measureFiles(dist, uris) {
    const sizes = await Promise.all(uris.map(async (uri) => (await brotli(readFileSync(join(dist, uri)))).length));
    const files = {};
    uris.forEach((uri, index) => {
        files[displayName(uri)] = (files[displayName(uri)] ?? 0) + sizes[index];
    });

    return files;
}

/** What the build ships more than once, as `{ name: copies }`, and the script names that are unsafe to cache. */
export function inspect(dist) {
    const copies = new Map();
    const libraries = {};
    const unsafe = [];

    const scripts = readdirSync(dist, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && COMPRESSED.test(entry.name))
        .map((entry) => join(entry.parentPath, entry.name))
        .sort();
    for (const file of scripts) {
        const source = readFileSync(file);
        // Small files are often the same on purpose: an extension without styles has an empty stylesheet.
        if (source.length < 10 * 1024) {
            continue;
        }

        const digest = createHash('sha256').update(source).digest('hex');
        copies.set(digest, [...(copies.get(digest) ?? []), basename(stableName(file))]);

        const text = source.toString('utf8');
        for (const [name, marker] of Object.entries(LIBRARIES)) {
            libraries[name] = (libraries[name] ?? 0) + (text.match(marker)?.length ?? 0);
        }

        const loaded = HASHED.test(`/${basename(file)}`) && file.endsWith('.js') && text.match(/[\w@/.-]+-[0-9a-f]{32}\.(js|css)/);
        if (loaded) {
            unsafe.push(`${stableName(relative(dist, file))} loads ${stableName(loaded[0])}`);
        }
    }

    const duplicates = Object.fromEntries(
        [...[...copies.values()].map((names) => [names[0], names.length]), ...Object.entries(libraries)].filter(([, count]) => count > 1).sort(([a], [b]) => a.localeCompare(b))
    );

    return { duplicates, unsafe };
}

export async function measure(dist) {
    dist = resolve(dist);
    const groups = {};
    for (const [group, uris] of Object.entries(readBuild(dist))) {
        groups[group] = await measureFiles(dist, uris);
    }

    return { groups, ...inspect(dist) };
}

export function compare(current, budget) {
    const rows = Object.entries(current.groups).map(([name, files]) => {
        const size = sum(Object.values(files));
        const recorded = budget.groups[name] ? sum(Object.values(budget.groups[name])) : null;
        const growth = recorded ? size / recorded - 1 : null;
        return { name, size, recorded, growth, over: growth !== null && growth > TOLERANCE };
    });
    const problems = [
        ...Object.entries(current.duplicates)
            .filter(([name, copies]) => copies > (budget.duplicates?.[name] ?? 1))
            .map(([name, copies]) => `${name}: ${copies} copies, ${budget.duplicates?.[name] ?? 1} recorded`),
        ...current.unsafe.filter((entry) => !budget.unsafe?.includes(entry)).map((entry) => `${entry} by its hashed name`),
    ];

    return { rows, problems, failed: problems.length > 0 || rows.some((row) => row.over) };
}

const kb = (bytes) => (bytes / 1024).toLocaleString('en', { maximumFractionDigits: 1 });
const percent = (value) => `${value > 0 ? '+' : ''}${(value * 100).toFixed(1)} %`;

export function markdown(current, budget, { rows, problems, failed }) {
    const lines = ['### Console bundle size', '', 'Brotli, in KB, against `console/bundle-size.json`.', '', '| | Recorded | This build | Change |', '| --- | ---: | ---: | ---: |'];
    for (const { name, size, recorded, growth, over } of rows) {
        lines.push(`| ${name} | ${recorded === null ? '–' : kb(recorded)} | ${kb(size)} | ${growth === null ? 'new' : percent(growth)}${over ? ' ❌' : ''} |`);
    }

    const before = budget.groups[FIRST_LOAD] ?? {};
    lines.push('', '<details><summary>First load, by file</summary>', '', '| File | Recorded | This build |', '| --- | ---: | ---: |');
    for (const [file, size] of Object.entries(current.groups[FIRST_LOAD])) {
        lines.push(`| \`${file}\` | ${file in before ? kb(before[file]) : '–'} | ${kb(size)} |`);
    }
    lines.push('', '</details>');

    if (problems.length) {
        lines.push('', '**Duplicates and unsafe names** ❌', '', ...problems.map((problem) => `- ${problem}`));
    }
    if (failed) {
        lines.push('', 'If this is intended, run `node scripts/bundle-size.mjs dist --update` and commit it, or add the `bundle-size-accepted` label and re-run the failed job.');
    }

    return `${lines.join('\n')}\n`;
}

async function main(args) {
    const option = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : undefined);
    const flag = (name) => args.includes(name) && Boolean(args.splice(args.indexOf(name), 1));

    const budgetFile = resolve(option('--budget') ?? join(fileURLToPath(import.meta.url), '../../bundle-size.json'));
    const report = option('--report');
    const update = flag('--update');
    const [dist] = args;
    if (!dist) {
        console.error('Usage: node scripts/bundle-size.mjs <dist> [--budget <file>] [--update] [--report <file.md>]');
        return 2;
    }

    const current = await measure(dist);
    if (update) {
        writeFileSync(budgetFile, `${JSON.stringify(current, null, 4)}\n`);
        console.log(`✓ recorded in ${budgetFile}`);
        return 0;
    }

    const budget = JSON.parse(readFileSync(budgetFile, 'utf8'));
    const result = compare(current, budget);
    const text = markdown(current, budget, result);
    console.log(text);
    if (report) {
        writeFileSync(report, text);
    }

    return result.failed ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        process.exitCode = await main(process.argv.slice(2));
    } catch (error) {
        console.error(`✗ ${error.message}`);
        process.exitCode = 2;
    }
}
