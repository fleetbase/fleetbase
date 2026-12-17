<?php

namespace App\Console\Commands\Concerns;

use Illuminate\Contracts\Process\ProcessResult;
use Illuminate\Support\Facades\Process;

/**
 * Runs Composer in one of the API's two projects (api/ or api/extensions/), echoing the command and
 * streaming its output to the console.
 *
 * Composer gets this instance's Registry Service token, so it can download paid extensions again (an empty
 * vendor/ after a restore, or a version core forces to change). The token is the one registry-bridge keeps
 * encrypted in the settings table; it goes to Composer through COMPOSER_AUTH, the same way the extension
 * installer passes it, and is never written to a file or shown in the output.
 */
trait RunsComposer
{
    /** registry-bridge's settings and credential classes, by name so the API runs without the package. */
    protected string $registryConfigClass = 'Fleetbase\\RegistryBridge\\Support\\RegistryConfig';

    protected string $packageAuthClass = 'Fleetbase\\RegistryBridge\\Support\\PackageAuth';

    /**
     * @param array<int, string> $command
     */
    protected function runComposer(string $cwd, array $command): ProcessResult
    {
        $this->line('<comment>$ ' . implode(' ', $command) . '</comment>  (in ' . $cwd . ')');

        $process = Process::path($cwd)->forever();
        $env     = $this->composerEnvironment();
        if ($env !== []) {
            $process = $process->env($env);
        }

        return $process->run($command, $this->relayOutput(...));
    }

    /**
     * COMPOSER_AUTH with this instance's Registry Service token added to any credentials already in the
     * environment, or nothing when the instance isn't registered, registry-bridge isn't installed, or its
     * settings can't be read (no database yet).
     *
     * @return array<string, string>
     */
    protected function composerEnvironment(): array
    {
        $config = $this->registryConfigClass;
        $auth   = $this->packageAuthClass;
        if (!class_exists($config) || !class_exists($auth)) {
            return [];
        }

        try {
            $existing = getenv('COMPOSER_AUTH');

            return (new $auth($config::current()))->composerEnv(is_string($existing) ? $existing : null);
        } catch (\Throwable $e) {
            $this->line('<comment>Composer runs without the Registry Service token: ' . $e->getMessage() . '</comment>');

            return [];
        }
    }

    /**
     * Process output callback: Composer writes progress to stderr, so both streams are shown.
     */
    public function relayOutput(string $type, string $output): void
    {
        $this->output->write($output);
    }
}
