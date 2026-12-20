// The files of a production build whose name contains a hash of their content:
//   vendor-0a1b…(32).js      fingerprinted by ember-cli
//   chunk.123.0a1b…(20).js   named by webpack
//
// A new build gives changed content a new name, so browsers may keep these for good.
// Keep in step with console/nginx.conf, .s3deploy.yml and .s3deploy.brotli.yml.
export const HASHED = /(-[0-9a-f]{32}|\/chunk\.[^/]+\.[0-9a-f]{20})\.[a-z0-9]+$/;

/** A file's name without its hash, so the same file can be found in another build. */
export function stableName(path) {
    return path.replace(/-[0-9a-f]{32}(?=\.[a-z0-9]+$)/, '').replace(/(\/chunk\.[^/]+)\.[0-9a-f]{20}(?=\.[a-z0-9]+$)/, '$1');
}
