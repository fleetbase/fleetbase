<?php

namespace App\Console\Commands;

use App\Console\Commands\Concerns\RunsComposer;
use App\Support\Extensions\CorePlatform;
use App\Support\Extensions\Extensions;
use Illuminate\Console\Command;

/**
 * Re-resolve the extensions project after core's packages changed (a core upgrade or `composer update`).
 *
 * Regenerates fleetbase/core-platform from api/vendor, then updates only that metapackage in
 * api/extensions: Composer drops packages core now ships, adds ones core no longer ships, and fails,
 * naming the extension, when an installed extension does not accept the new core.
 */
class ExtensionsSync extends Command
{
    use RunsComposer;

    protected $signature = 'extensions:sync
                            {--check : Resolve without writing api/extensions/composer.lock or vendor/}
                            {--force : Re-resolve even when core-platform did not change}
                            {--composer=composer : The Composer binary}';

    protected $description = 'Re-resolve installed extensions (api/extensions) against the packages core installs';

    public function handle(): int
    {
        $extensions = (string) $this->laravel->make('path.extensions');

        if (!is_file($extensions . '/composer.json')) {
            $this->components->info('No extensions manifest at ' . $extensions . '; nothing to sync.');

            return self::SUCCESS;
        }

        try {
            CorePlatform::write($this->laravel->basePath(), $extensions);
        } catch (\RuntimeException $e) {
            $this->components->error($e->getMessage());

            return self::FAILURE;
        }

        if (!$this->option('force') && !$this->option('check') && $this->isResolved($extensions)) {
            $this->components->info('The extensions are resolved against core\'s packages; the extensions lock is current.');

            return self::SUCCESS;
        }

        // Without a lock (a manifest written by hand) a partial update is refused, so resolve everything.
        $command = [(string) $this->option('composer'), 'update', ...(is_file($extensions . '/composer.lock') ? [CorePlatform::PACKAGE] : []), '--no-interaction'];
        if ($this->option('check')) {
            $command[] = '--dry-run';
        }

        $result = $this->runComposer($extensions, $command);
        if (!$result->successful()) {
            $this->components->error(sprintf('Composer failed (exit code %d); see its output above. If it reports a conflict, an installed extension does not accept the packages core now installs: update or remove that extension in api/extensions, or keep the previous core.', (int) $result->exitCode()));

            return self::FAILURE;
        }

        $this->components->info($this->option('check') ? 'Installed extensions resolve against core.' : 'Extensions re-resolved against core.');

        return self::SUCCESS;
    }

    /**
     * Whether api/extensions is resolved against the core-platform file as it is now: its lock records the
     * same require, provide and conflict for the metapackage, and its vendor is installed and loads.
     *
     * Not "did this run rewrite the file": core's post-autoload-dump (scripts/extensions-core-platform.php)
     * and --check write it before the lock is brought up to date.
     */
    protected function isResolved(string $extensions): bool
    {
        $platform = json_decode((string) @file_get_contents($extensions . '/' . CorePlatform::DIRECTORY . '/composer.json'), true);
        $lock     = json_decode((string) @file_get_contents($extensions . '/composer.lock'), true);

        if (!is_array($platform) || !is_array($lock) || Extensions::$autoloaderFailed || !is_file($extensions . '/vendor/composer/installed.json')) {
            return false;
        }

        foreach ((array) ($lock['packages'] ?? []) as $package) {
            if (!is_array($package) || strtolower((string) ($package['name'] ?? '')) !== CorePlatform::PACKAGE) {
                continue;
            }
            foreach (['require', 'provide', 'conflict'] as $links) {
                $locked  = (array) ($package[$links] ?? []);
                $current = (array) ($platform[$links] ?? []);
                ksort($locked);
                ksort($current);
                if ($locked !== $current) {
                    return false;
                }
            }

            return true;
        }

        return false;
    }
}
