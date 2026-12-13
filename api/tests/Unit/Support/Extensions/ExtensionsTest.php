<?php

namespace Tests\Unit\Support\Extensions;

use App\Support\Extensions\Extensions;
use App\Support\Extensions\ExtensionsPackageManifest;
use Composer\Autoload\ClassLoader;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\PackageManifest;
use PHPUnit\Framework\TestCase;
use Tests\Concerns\MakesComposerProjects;

class ExtensionsTest extends TestCase
{
    use MakesComposerProjects;

    private ?ClassLoader $loaded = null;

    protected function tearDown(): void
    {
        Extensions::$autoloaderFailed = false;
        $this->loaded?->unregister();
        $this->removeProjects();
        parent::tearDown();
    }

    public function test_the_application_boots_with_the_extensions_path_and_package_manifest_bound(): void
    {
        $app = require __DIR__ . '/../../../../bootstrap/app.php';

        $this->assertSame($app->basePath('extensions'), $app->make('path.extensions'));
        $this->assertInstanceOf(ExtensionsPackageManifest::class, $app->make(PackageManifest::class));
        $this->assertSame($app->basePath('extensions'), $app->make(PackageManifest::class)->extensionsPath);
    }

    public function test_register_binds_a_given_path_and_loads_nothing_without_a_vendor(): void
    {
        $root = $this->makeCore();
        $app  = new Application($root);

        Extensions::register($app, $root . '/elsewhere/');

        $this->assertSame($root . '/elsewhere', $app->make('path.extensions'));
        $this->assertSame($root . '/elsewhere', $app->make(PackageManifest::class)->extensionsPath);
        $this->assertNull(Extensions::loadAutoloader($root . '/elsewhere'));
    }

    public function test_the_extensions_autoloader_is_registered_after_cores(): void
    {
        $root   = $this->makeCore();
        $vendor = $root . '/extensions/vendor';
        mkdir($vendor . '/acme/src', 0775, true);
        file_put_contents($vendor . '/acme/src/ExtensionsTestFixture.php', '<?php namespace AcmeExtensionsTest; class ExtensionsTestFixture {}');
        $this->writeComposerAutoloadFiles($vendor);
        // What Composer's autoload.php does: build a loader and register it in front of the others.
        file_put_contents($vendor . '/autoload.php', sprintf(
            '<?php $loader = new \Composer\Autoload\ClassLoader(%s); $loader->addPsr4("AcmeExtensionsTest\\\\", %s); $loader->register(true); return $loader;',
            var_export($vendor, true),
            var_export($vendor . '/acme/src', true),
        ));

        $this->loaded = Extensions::loadAutoloader($root . '/extensions');

        $this->assertInstanceOf(ClassLoader::class, $this->loaded);
        $this->assertSame($vendor, array_key_last(ClassLoader::getRegisteredLoaders()), 'searched after every loader registered before it');
        $this->assertTrue(class_exists('AcmeExtensionsTest\\ExtensionsTestFixture'));
    }

    public function test_an_autoload_file_that_returns_no_loader_is_ignored(): void
    {
        $root = $this->makeCore();
        $this->writeComposerAutoloadFiles($root . '/extensions/vendor');
        file_put_contents($root . '/extensions/vendor/autoload.php', '<?php return null;');

        $this->assertNull(Extensions::loadAutoloader($root . '/extensions'));
        $this->assertFalse(Extensions::$autoloaderFailed);
    }

    public function test_a_half_written_vendor_folder_is_logged_and_the_application_boots_without_extensions(): void
    {
        $root   = $this->makeCore();
        $vendor = $root . '/extensions/vendor';
        $log    = $root . '/php-error.log';
        $before = ini_set('error_log', $log);

        try {
            // Composer was killed while it dumped the autoloader: autoload.php is there, a file it requires is not.
            mkdir($vendor, 0775, true);
            file_put_contents($vendor . '/autoload.php', '<?php return require __DIR__ . "/composer/autoload_real.php";');
            $this->assertNull(Extensions::loadAutoloader($root . '/extensions'));
            $this->assertTrue(Extensions::$autoloaderFailed);

            // Or a file was cut off mid-write.
            $this->writeComposerAutoloadFiles($vendor);
            file_put_contents($vendor . '/autoload.php', '<?php return new \Composer\Autoload\ClassLoader(');
            mkdir($root . '/bootstrap/cache', 0775, true);
            file_put_contents($root . '/bootstrap/cache/packages.php', '<?php return ["acme/widgets-api" => ["providers" => ["Acme\\Widgets\\ServiceProvider"]]];');
            $app = new Application($root);

            Extensions::register($app);

            $this->assertTrue(Extensions::$autoloaderFailed);
            $this->assertFileDoesNotExist($root . '/bootstrap/cache/packages.php', 'the cached manifest listed providers that can no longer load');
            $this->assertSame([], $app->make(PackageManifest::class)->providers());
            $this->assertStringContainsString('Starting without the installed extensions', (string) file_get_contents($log));
        } finally {
            ini_set('error_log', (string) $before);
        }

        // A later load that works clears the flag.
        $this->assertNull(Extensions::loadAutoloader($root . '/elsewhere'));
        $this->assertFalse(Extensions::$autoloaderFailed);
    }

    private function writeComposerAutoloadFiles(string $vendor): void
    {
        @mkdir($vendor . '/composer', 0775, true);
        file_put_contents($vendor . '/composer/autoload_real.php', '<?php');
        file_put_contents($vendor . '/composer/autoload_static.php', '<?php');
    }
}
