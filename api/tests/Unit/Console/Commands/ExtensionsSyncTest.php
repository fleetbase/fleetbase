<?php

namespace Tests\Unit\Console\Commands;

use App\Console\Commands\ExtensionsSync;
use App\Support\Extensions\CorePlatform;
use App\Support\Extensions\Extensions;
use Illuminate\Process\PendingProcess;
use Illuminate\Support\Facades\Process;
use Symfony\Component\Console\Output\BufferedOutput;
use Tests\Concerns\MakesComposerProjects;
use Tests\TestCase;

class ExtensionsSyncTest extends TestCase
{
    use MakesComposerProjects;

    private string $api;

    protected function setUp(): void
    {
        parent::setUp();

        $this->api = $this->makeCore(installed: ['packages' => [['name' => 'fleetbase/core-api', 'version' => '1.6.73', 'version_normalized' => '1.6.73.0']]]);
        $this->writeJson($this->api . '/extensions/composer.json', ['require' => ['fleetbase/core-platform' => '*']]);
        $this->app->setBasePath($this->api);
        $this->app->instance('path.extensions', $this->api . '/extensions');
        Process::fake();
    }

    protected function tearDown(): void
    {
        Extensions::$autoloaderFailed = false;
        $this->removeProjects();
        parent::tearDown();
    }

    /**
     * The state after a Composer run in api/extensions: the lock records core-platform as it is now and
     * vendor/ is installed.
     */
    private function resolveAgainstCore(): void
    {
        $extensions = $this->api . '/extensions';
        CorePlatform::write($this->api, $extensions);
        $platform = $this->readJsonFile($extensions . '/core-platform/composer.json');

        $this->writeJson($extensions . '/composer.lock', ['packages' => [
            ['name' => 'acme/widgets-api', 'version' => '1.0.0'],
            ['name' => 'fleetbase/core-platform', 'version' => '1.0.0', 'type' => 'metapackage', ...array_intersect_key($platform, array_flip(['require', 'provide', 'conflict']))],
        ]]);
        $this->writeJson($extensions . '/vendor/composer/installed.json', ['packages' => []]);
    }

    private function ranComposer(array $command): void
    {
        Process::assertRan(fn (PendingProcess $process) => $process->command === $command && $process->path === $this->api . '/extensions');
    }

    public function test_it_rewrites_core_platform_and_updates_only_that_package(): void
    {
        file_put_contents($this->api . '/extensions/composer.lock', '{}');

        $this->artisan('extensions:sync')->expectsOutputToContain('Extensions re-resolved against core.')->assertSuccessful();

        $this->assertFileExists($this->api . '/extensions/core-platform/composer.json');
        $this->ranComposer(['composer', 'update', 'fleetbase/core-platform', '--no-interaction']);
    }

    public function test_a_lock_resolved_against_this_core_needs_no_composer_run_unless_forced(): void
    {
        $this->resolveAgainstCore();

        $this->artisan('extensions:sync')->expectsOutputToContain('the extensions lock is current')->assertSuccessful();
        Process::assertNothingRan();

        $this->artisan('extensions:sync', ['--force' => true, '--composer' => '/usr/bin/composer'])->assertSuccessful();
        $this->ranComposer(['/usr/bin/composer', 'update', 'fleetbase/core-platform', '--no-interaction']);
        Process::assertRanTimes(fn () => true, 1);
    }

    public function test_a_core_platform_file_rewritten_before_the_sync_still_re_resolves(): void
    {
        $this->resolveAgainstCore();

        // A core `composer update`: post-autoload-dump (scripts/extensions-core-platform.php) rewrites the
        // file first, then post-update-cmd runs extensions:sync. --check rewrites it the same way.
        $this->writeJson($this->api . '/vendor/composer/installed.json', ['packages' => [['name' => 'fleetbase/core-api', 'version' => '1.6.74', 'version_normalized' => '1.6.74.0']]]);
        CorePlatform::write($this->api, $this->api . '/extensions');

        $this->artisan('extensions:sync')->expectsOutputToContain('Extensions re-resolved against core.')->assertSuccessful();
        $this->ranComposer(['composer', 'update', 'fleetbase/core-platform', '--no-interaction']);
    }

    public function test_a_missing_vendor_or_an_autoloader_that_failed_to_load_re_resolves(): void
    {
        $this->resolveAgainstCore();
        Extensions::$autoloaderFailed = true;
        $this->artisan('extensions:sync')->expectsOutputToContain('Extensions re-resolved against core.')->assertSuccessful();
        Process::assertRanTimes(fn () => true, 1);

        Extensions::$autoloaderFailed = false;
        unlink($this->api . '/extensions/vendor/composer/installed.json');
        $this->artisan('extensions:sync')->expectsOutputToContain('Extensions re-resolved against core.')->assertSuccessful();
        Process::assertRanTimes(fn () => true, 2);
    }

    public function test_check_is_a_dry_run_and_a_missing_lock_resolves_everything(): void
    {
        $this->artisan('extensions:sync', ['--check' => true])->expectsOutputToContain('Installed extensions resolve against core.')->assertSuccessful();

        $this->ranComposer(['composer', 'update', '--no-interaction', '--dry-run']);
    }

    public function test_a_failed_composer_run_fails_the_command_with_its_exit_code(): void
    {
        Process::fake(['*' => Process::result(errorOutput: 'Problem 1', exitCode: 2)]);

        $this->artisan('extensions:sync')
            ->expectsOutputToContain('Composer failed (exit code 2); see its output above. If it reports a conflict, an installed extension does not accept the packages core now installs')
            ->assertFailed();
    }

    public function test_without_a_manifest_or_an_installed_core_there_is_nothing_to_sync(): void
    {
        unlink($this->api . '/extensions/composer.json');
        $this->artisan('extensions:sync')->expectsOutputToContain('nothing to sync')->assertSuccessful();

        $this->writeJson($this->api . '/extensions/composer.json', []);
        unlink($this->api . '/vendor/composer/installed.json');
        $this->artisan('extensions:sync')->expectsOutputToContain('Core is not installed')->assertFailed();

        Process::assertNothingRan();
    }

    public function test_composer_output_is_relayed_to_the_console(): void
    {
        $command = $this->app->make(ExtensionsSync::class);
        $buffer  = new BufferedOutput();
        $command->setOutput(new \Illuminate\Console\OutputStyle(new \Symfony\Component\Console\Input\ArrayInput([]), $buffer));

        $command->relayOutput('err', "Loading composer repositories\n");

        $this->assertSame("Loading composer repositories\n", $buffer->fetch());
    }

    public function test_composer_gets_the_registry_token_of_a_registered_instance(): void
    {
        config([
            'registry-bridge.registry.service_url'    => 'https://registry.example.com',
            'registry-bridge.registry.instance_token' => 'flbi_test_token',
        ]);
        putenv('COMPOSER_AUTH={"github-oauth":{"github.com":"gh-token"}}');

        try {
            file_put_contents($this->api . '/extensions/composer.lock', '{}');
            $this->artisan('extensions:sync')->doesntExpectOutputToContain('flbi_test_token')->assertSuccessful();
        } finally {
            putenv('COMPOSER_AUTH');
        }

        Process::assertRan(function (PendingProcess $process) {
            $auth = json_decode($process->environment['COMPOSER_AUTH'] ?? '', true);

            return ($auth['bearer']['registry.example.com'] ?? null) === 'flbi_test_token'
                && ($auth['github-oauth']['github.com'] ?? null) === 'gh-token';
        });
    }

    public function test_an_unregistered_instance_runs_composer_without_credentials(): void
    {
        config(['registry-bridge.registry.service_url' => 'https://registry.example.com', 'registry-bridge.registry.instance_token' => null]);
        file_put_contents($this->api . '/extensions/composer.lock', '{}');

        $this->artisan('extensions:sync')->assertSuccessful();

        Process::assertRan(fn (PendingProcess $process) => !array_key_exists('COMPOSER_AUTH', $process->environment));
    }

    /**
     * An ExtensionsSync with buffered output and registry-bridge's classes replaced.
     */
    private function syncWith(string $configClass, string $authClass, BufferedOutput $buffer): ExtensionsSync
    {
        $command = $this->app->make(ExtensionsSync::class);
        $command->setOutput(new \Illuminate\Console\OutputStyle(new \Symfony\Component\Console\Input\ArrayInput([]), $buffer));
        (function () use ($configClass, $authClass) {
            $this->registryConfigClass = $configClass;
            $this->packageAuthClass    = $authClass;
        })->call($command);

        return $command;
    }

    private function environmentOf(ExtensionsSync $command): array
    {
        return (fn () => $this->composerEnvironment())->call($command);
    }

    public function test_without_registry_bridge_composer_runs_without_credentials(): void
    {
        $command = $this->syncWith('Missing\\RegistryConfig', 'Missing\\PackageAuth', new BufferedOutput());

        $this->assertSame([], $this->environmentOf($command));
    }

    public function test_settings_that_cannot_be_read_leave_composer_without_credentials_and_say_so(): void
    {
        $failing = new class {
            public static function current(): never
            {
                throw new \RuntimeException('no database connection');
            }
        };
        $buffer  = new BufferedOutput();
        $command = $this->syncWith($failing::class, 'Fleetbase\\RegistryBridge\\Support\\PackageAuth', $buffer);

        $this->assertSame([], $this->environmentOf($command));
        $this->assertStringContainsString('Composer runs without the Registry Service token: no database connection', $buffer->fetch());
    }
}
