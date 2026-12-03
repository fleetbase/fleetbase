<?php

namespace App\Support\Extensions;

use Composer\Autoload\ClassLoader;
use Illuminate\Filesystem\Filesystem;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\PackageManifest;

/**
 * Wires the extensions project (api/extensions, see its README) into the application: its autoloader
 * after core's, its packages into Laravel's package discovery, and its path as `path.extensions`.
 *
 * Called from bootstrap/app.php, so it covers artisan, HTTP, Octane workers and the test suite alike.
 * Without an api/extensions/vendor folder (no extensions installed) only the path is bound.
 */
final class Extensions
{
    /** True when api/extensions/vendor has an autoloader that could not be loaded (see loadAutoloader()). */
    public static bool $autoloaderFailed = false;

    public static function register(Application $app, ?string $path = null): void
    {
        $path = rtrim($path ?? $app->basePath('extensions'), '/');

        $app->instance('path.extensions', $path);
        self::loadAutoloader($path);

        // Without its autoloader no extension class loads. Drop the cached package manifest so discovery runs
        // again and leaves the extensions' providers out (ExtensionsPackageManifest::build()); the application,
        // and `php artisan extensions:sync`, which repairs the vendor folder, still boot.
        if (self::$autoloaderFailed) {
            @unlink($app->getCachedPackagesPath());
        }

        $app->singleton(PackageManifest::class, fn () => new ExtensionsPackageManifest(new Filesystem(), $app->basePath(), $app->getCachedPackagesPath(), $path));
    }

    /**
     * Require the extensions project's autoloader and move it behind core's.
     *
     * Composer registers every autoloader in front of those already registered, so without the move a
     * class that both projects ship would load from the extensions vendor. core-platform keeps core's
     * packages out of that vendor; this keeps core first if one gets in anyway.
     *
     * A vendor folder a Composer run left half-written (the process was killed) must not stop the boot: the
     * failure is logged, $autoloaderFailed is set and the application starts without the extensions.
     */
    public static function loadAutoloader(string $path): ?ClassLoader
    {
        self::$autoloaderFailed = false;

        $vendor   = rtrim($path, '/') . '/vendor';
        $autoload = $vendor . '/autoload.php';
        if (!is_file($autoload)) {
            return null;
        }

        try {
            // A missing file inside autoload.php is a fatal error, not an exception, so look first.
            foreach (['autoload_real.php', 'autoload_static.php'] as $file) {
                if (!is_file($vendor . '/composer/' . $file)) {
                    throw new \RuntimeException($vendor . '/composer/' . $file . ' is missing');
                }
            }

            $loader = require $autoload;
        } catch (\Throwable $e) {
            self::$autoloaderFailed = true;
            error_log(sprintf('[extensions] Could not load %s (%s). Starting without the installed extensions; run `php artisan extensions:sync` to reinstall them.', $autoload, $e->getMessage()));

            return null;
        }
        if (!$loader instanceof ClassLoader) {
            return null;
        }

        $loader->unregister();
        $loader->register(false);

        return $loader;
    }
}
