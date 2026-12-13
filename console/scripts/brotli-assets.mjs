#!/usr/bin/env node
// Copies a console build and brotli-compresses its .js and .css files in the copy.
//
// The deploy uploads the copy with `Content-Encoding: br` (.s3deploy.brotli.yml). The CDN
// passes a file that already has an encoding through as it is, so every browser gets the
// brotli file, at the best quality, whatever its size. Compressing at the CDN instead
// would skip files over 10,000,000 bytes and use a faster, weaker setting.
//
// Every .js and .css file is compressed, however small: the upload marks all of them as
// brotli, and a file left as it is would be unreadable. Each result is decompressed again
// and compared with the source before it is written.
//
// The source build is left untouched, so the script can be run again.
//
// Usage:
//   node scripts/brotli-assets.mjs <dist> <out>

import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { availableParallelism } from 'node:os';
import process from 'node:process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const compress = promisify(zlib.brotliCompress);
const decompress = promisify(zlib.brotliDecompress);

export const COMPRESSED = /\.(js|css)$/;

function walk(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : entry.isFile() ? [full] : [];
    });
}

export async function brotli(source) {
    const compressed = await compress(source, {
        params: {
            [zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MAX_QUALITY,
            [zlib.constants.BROTLI_PARAM_LGWIN]: zlib.constants.BROTLI_MAX_WINDOW_BITS,
            [zlib.constants.BROTLI_PARAM_SIZE_HINT]: source.length,
        },
    });

    if (!(await decompress(compressed)).equals(source)) {
        throw new Error('the compressed file does not decompress to its source');
    }

    return compressed;
}

/**
 * @returns {Promise<{files: number, before: number, after: number}>}
 */
export async function brotliAssets(dist, out, { concurrency = availableParallelism() } = {}) {
    dist = resolve(dist);
    out = resolve(out);

    if (!existsSync(join(dist, 'index.html'))) {
        throw new Error(`${dist} is not a console build: it has no index.html`);
    }
    if (out === dist || out.startsWith(`${dist}/`) || dist.startsWith(`${out}/`)) {
        throw new Error('the output folder must be outside the build, and the build outside it');
    }

    rmSync(out, { recursive: true, force: true });
    cpSync(dist, out, { recursive: true });

    // Largest first, so the big files do not all end up on one worker at the end.
    const queue = walk(out)
        .filter((file) => COMPRESSED.test(file))
        .sort((a, b) => statSync(b).size - statSync(a).size);
    const totals = { files: queue.length, before: 0, after: 0 };

    const worker = async () => {
        for (let file = queue.shift(); file; file = queue.shift()) {
            const source = readFileSync(file);
            let compressed;
            try {
                compressed = await brotli(source);
            } catch (error) {
                throw new Error(`${relative(out, file)}: ${error.message}`);
            }
            writeFileSync(file, compressed);
            totals.before += source.length;
            totals.after += compressed.length;
        }
    };

    await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));

    return totals;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [dist, out] = process.argv.slice(2);
    if (!dist || !out) {
        console.error('Usage: node scripts/brotli-assets.mjs <dist> <out>');
        process.exit(2);
    }

    const started = Date.now();
    try {
        const { files, before, after } = await brotliAssets(dist, out);
        const mb = (bytes) => (bytes / 1048576).toFixed(1);
        console.log(`✓ ${files} .js and .css files: ${mb(before)} MB → ${mb(after)} MB brotli, in ${Math.round((Date.now() - started) / 1000)} s (${out})`);
    } catch (error) {
        console.error(`✗ ${error.message}`);
        process.exit(1);
    }
}
