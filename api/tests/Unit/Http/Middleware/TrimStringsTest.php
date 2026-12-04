<?php

namespace Tests\Unit\Http\Middleware;

use App\Http\Middleware\TrimStrings;
use Illuminate\Http\Request;
use Tests\TestCase;

/** Covers application-specific trimming rules. */
class TrimStringsTest extends TestCase
{
    public function test_trims_regular_string_input(): void
    {
        $middleware = new TrimStrings($this->app);
        $request = Request::create('/', 'POST', ['name' => '  Fleetbase  ']);

        $middleware->handle($request, fn (Request $request) => response()->noContent());

        $this->assertSame('Fleetbase', $request->input('name'));
    }

    public function test_preserves_password_fields_exactly(): void
    {
        $middleware = new TrimStrings($this->app);
        $request = Request::create('/', 'POST', [
            'current_password' => '  current  ',
            'password' => '  secret  ',
            'password_confirmation' => '  secret  ',
            'name' => '  Yousha  ',
        ]);

        $middleware->handle($request, fn (Request $request) => response()->noContent());

        $this->assertSame('  current  ', $request->input('current_password'));
        $this->assertSame('  secret  ', $request->input('password'));
        $this->assertSame('  secret  ', $request->input('password_confirmation'));
        $this->assertSame('Yousha', $request->input('name'));
    }

    public function test_trims_nested_string_values(): void
    {
        $middleware = new TrimStrings($this->app);
        $request = Request::create('/', 'POST', [
            'profile' => ['name' => '  Fleetbase  '],
        ]);

        $middleware->handle($request, fn (Request $request) => response()->noContent());

        $this->assertSame('Fleetbase', $request->input('profile.name'));
    }
}
