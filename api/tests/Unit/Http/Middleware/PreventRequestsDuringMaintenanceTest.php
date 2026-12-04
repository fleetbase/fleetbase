<?php

namespace Tests\Unit\Http\Middleware;

use App\Http\Middleware\PreventRequestsDuringMaintenance;
use Illuminate\Http\Request;
use Tests\TestCase;

/** Covers Fleetbase's maintenance-mode allow-list configuration. */
class PreventRequestsDuringMaintenanceTest extends TestCase
{
    public function test_no_uri_is_exempted_from_maintenance_mode(): void
    {
        $middleware = new PreventRequestsDuringMaintenance($this->app);

        $this->assertSame([], $middleware->getExcludedPaths());
    }

    public function test_requests_are_rejected_when_the_application_is_in_maintenance_mode(): void
    {
        $this->artisan('down');

        try {
            $response = $this->get('/health');

            $response->assertStatus(503);
        } finally {
            $this->artisan('up');
        }
    }

    public function test_requests_are_processed_normally_when_the_application_is_not_in_maintenance_mode(): void
    {
        $response = $this->get('/health');

        $response->assertOk();
        $response->assertJsonPath('status', 'ok');
    }
}
