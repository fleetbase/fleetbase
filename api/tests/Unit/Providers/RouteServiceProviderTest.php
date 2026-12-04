<?php

namespace Tests\Unit\Providers;

use App\Providers\RouteServiceProvider;
use Tests\TestCase;

/** Covers Fleetbase-specific route provider behavior. */
class RouteServiceProviderTest extends TestCase
{
    public function test_authenticated_guest_redirect_target_is_the_api_root(): void
    {
        $this->assertSame('/', RouteServiceProvider::HOME);
    }

    public function test_health_route_returns_status_and_elapsed_time(): void
    {
        (new RouteServiceProvider($this->app))->boot();

        $response = $this->get('/health');

        $response->assertOk();
        $response->assertJsonPath('status', 'ok');
        $response->assertJsonStructure(['status', 'time']);
        $this->assertIsNumeric($response->json('time'));
    }
}
