<?php

declare(strict_types=1);

// Prints the COMPOSER_AUTH value for the api/extensions install of the image build (docker/Dockerfile), or
// nothing when the build has no credentials to pass.
//
//   - Core's auth.json (the GitHub token, when the build was given GITHUB_AUTH_KEY). Composer reads auth.json
//     only from the project it runs in, so it is passed on to the extensions project.
//   - The build secret `registry_token`. It goes to the Registry Service only (REGISTRY_SERVICE_URL, default
//     https://registry.fleetbase.io), as a bearer token, for the private and paid extensions
//     api/extensions/composer.json requires from the registry's Composer repository.
//
// Usage: php extensions-composer-auth.php [auth.json] [token file] [registry url]

$authFile  = $argv[1] ?? 'auth.json';
$tokenFile = $argv[2] ?? '/run/secrets/registry_token';
$registry  = trim((string) ($argv[3] ?? (getenv('REGISTRY_SERVICE_URL') ?: '')));
if ($registry === '') {
    $registry = 'https://registry.fleetbase.io';
}

$auth = [];
if (is_file($authFile)) {
    $auth = json_decode((string) file_get_contents($authFile), true);
    if (!is_array($auth)) {
        fwrite(STDERR, "{$authFile} is not a JSON object.\n");
        exit(1);
    }
}

$token = is_file($tokenFile) ? trim((string) file_get_contents($tokenFile)) : '';
if ($token !== '') {
    $host = parse_url($registry, PHP_URL_HOST);
    if (!is_string($host) || $host === '') {
        fwrite(STDERR, "REGISTRY_SERVICE_URL ({$registry}) is not a URL, so the registry token has nowhere to go.\n");
        exit(1);
    }
    $port = parse_url($registry, PHP_URL_PORT);

    $auth['bearer'][$port ? "{$host}:{$port}" : $host] = $token;
}

if ($auth !== []) {
    echo json_encode($auth, JSON_UNESCAPED_SLASHES);
}
