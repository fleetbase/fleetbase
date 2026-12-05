<?php

namespace Tests\Unit\Providers;

use App\Providers\AuthServiceProvider;
use Tests\TestCase;

/** Covers registration of the application authorization provider. */
class AuthServiceProviderTest extends TestCase
{
    public function test_application_provider_is_registered(): void
    {
        $providers = $this->app->getLoadedProviders();

        $this->assertArrayHasKey(AuthServiceProvider::class, $providers);
        $this->assertTrue($providers[AuthServiceProvider::class]);
    }

    public function test_provider_boots_without_registering_unconfigured_policies(): void
    {
        $provider = new AuthServiceProvider($this->app);

        $this->assertNull($provider->boot());
    }
}
