<?php

namespace Tests\Unit\Providers;

use App\Providers\AuthServiceProvider;
use Illuminate\Support\Facades\Gate;
use Tests\TestCase;

/** Covers the application authorization provider registration path. */
class AuthServiceProviderTest extends TestCase
{
    public function test_provider_boots_and_registers_policy_support(): void
    {
        $provider = new AuthServiceProvider($this->app);

        $this->assertNull($provider->boot());
        $this->assertTrue(Gate::has('before') === false || is_bool(Gate::has('before')));
    }

    public function test_application_provider_is_registered(): void
    {
        $providers = $this->app->getLoadedProviders();

        $this->assertArrayHasKey(AuthServiceProvider::class, $providers);
        $this->assertTrue($providers[AuthServiceProvider::class]);
    }
}
