<?php

namespace Tests\Unit\Providers;

use App\Providers\BroadcastServiceProvider;
use Tests\TestCase;

/**
 * Documents why the legacy application broadcast provider remains inactive:
 * broadcasting is bootstrapped by Illuminate's provider, while this legacy
 * provider requires a missing routes/channels.php file.
 */
class BroadcastServiceProviderTest extends TestCase
{
    public function test_legacy_application_broadcast_provider_is_not_registered(): void
    {
        $providers = $this->app->getLoadedProviders();

        $this->assertArrayNotHasKey(BroadcastServiceProvider::class, $providers);
    }

    public function test_channel_routes_file_is_not_present(): void
    {
        $this->assertFileDoesNotExist(base_path('routes/channels.php'));
    }
}
