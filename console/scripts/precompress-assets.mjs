#!/usr/bin/env node
// Writes a .br and a .gz file beside every .js and .css file of a production build whose
// name contains a content hash. nginx.conf serves them as they are: smaller than
// compressing each response (brotli's and gzip's best settings are too slow for that), and no
// CPU time per request.
//
// Files without a hash are left alone, because they may be replaced after the build:
// fleetbase.config.json is mounted over at run time, and an old .gz beside it would win.
//
// This is for servers that choose a file by the browser's Accept-Encoding. The S3 deploys
// use brotli-assets.mjs, which compresses in place.
//
// Usage:
//   node scripts/precompress-assets.mjs <dist>

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, relative, resolve } from 'node:path';
import process from 'node:process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { brotli, COMPRESSED } from './brotli-assets.mjs';
import { HASHED } from './hashed-assets.mjs';

const gzip = promisify(zlib.gzip);

// Below this, headers outweigh what compression saves.
const MIN_BYTES = 1024;

/**
 * @returns {Promise<{files: number, before: number, brotli: number, gzip: number}>}
 */
export async function precompressAssets(dist, { concurrency = availableParallelism() } = {}) {
    dist = resolve(dist);
    if (!existsSync(join(dist, 'index.html'))) {
        throw new Error(`${dist} is not a console build: it has no index.html`);
    }

    // Largest first, so the big files do not all end up on one worker at the end.
    const queue = readdirSync(dist, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
        .filter((file) => COMPRESSED.test(file) && HASHED.test(file) && statSync(file).size >= MIN_BYTES)
        .sort((a, b) => statSync(b).size - statSync(a).size);
    const totals = { files: queue.length, before: 0, brotli: 0, gzip: 0 };

    const worker = async () => {
        for (let file = queue.shift(); file; file = queue.shift()) {
            const source = readFileSync(file);
            try {
                const [br, gz] = await Promise.all([brotli(source), gzip(source, { level: zlib.constants.Z_BEST_COMPRESSION })]);
                writeFileSync(`${file}.br`, br);
                writeFileSync(`${file}.gz`, gz);
                totals.before += source.length;
                totals.brotli += br.length;
                totals.gzip += gz.length;
            } catch (error) {
                throw new Error(`${relative(dist, file)}: ${error.message}`);
            }
        }
    };

    await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));

    return totals;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [dist] = process.argv.slice(2);
    if (!dist) {
        console.error('Usage: node scripts/precompress-assets.mjs <dist>');
        process.exit(2);
    }

    const started = Date.now();
    try {
        const totals = await precompressAssets(dist);
        const mb = (bytes) => (bytes / 1048576).toFixed(1);
        console.log(
            `✓ ${totals.files} files: ${mb(totals.before)} MB → ${mb(totals.brotli)} MB brotli, ${mb(totals.gzip)} MB gzip, in ${Math.round((Date.now() - started) / 1000)} s`
        );
    } catch (error) {
        console.error(`✗ ${error.message}`);
        process.exit(1);
    }
}
