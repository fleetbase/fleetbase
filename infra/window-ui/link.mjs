// Links every package in sources.json into a throwaway build tree: node link.mjs <build dir> <console|api>
// Only ever run on the build tree. The repository's own api/ and console/ manifests stay on published versions.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [root] = process.argv.slice(2);
const sources = JSON.parse(readFileSync(new URL('./sources.json', import.meta.url), 'utf8'));
const packages = Object.entries(sources.packages);
const edit = (file, change) => {
    const path = join(root, file);
    const json = JSON.parse(readFileSync(path, 'utf8'));
    change(json);
    writeFileSync(path, JSON.stringify(json, null, 4) + '\n');
};

edit('api/composer.json', (json) => {
    const linked = packages.filter(([, p]) => p.api);
    for (const [, p] of linked) {
        json.require[p.api] = '*';
    }
    const others = Array.isArray(json.repositories) ? json.repositories : Object.values(json.repositories ?? {});
    json.repositories = [...linked.map(([dir]) => ({ type: 'path', url: `../packages/${dir}`, options: { symlink: false } })), ...others];
});

edit('console/package.json', (json) => {
    for (const [, p] of packages.filter(([, p]) => p.engine)) {
        const group = json.devDependencies?.[p.engine] ? 'devDependencies' : 'dependencies';
        json[group] ??= {};
        json[group][p.engine] = 'workspace:*';
    }
});

// pnpm-workspace.yaml: replace the packages list and the overrides block, keep everything else.
const workspacePath = join(root, 'console/pnpm-workspace.yaml');
const blocks = readFileSync(workspacePath, 'utf8')
    .split(/\n(?=[a-zA-Z])/)
    .filter((block) => !/^(#|packages:|overrides:)/.test(block));
const engines = packages.filter(([, p]) => p.engine);
blocks.unshift(
    ['packages:', ...engines.map(([dir]) => `  - "../packages/${dir}"`)].join('\n'),
    ['overrides:', ...engines.map(([, p]) => `  "${p.engine}": "workspace:*"`)].join('\n')
);
writeFileSync(workspacePath, blocks.join('\n') + '\n');
