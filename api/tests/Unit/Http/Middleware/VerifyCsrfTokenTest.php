<?php

namespace Tests\Unit\Http\Middleware;

use App\Http\Middleware\VerifyCsrfToken;
use Illuminate\Http\Request;
use Illuminate\Session\TokenMismatchException;
use Tests\TestCase;

/** Covers the API's CSRF middleware defaults and unsafe-method enforcement. */
class VerifyCsrfTokenTest extends TestCase
{
    public function test_no_request_paths_are_excluded_from_csrf_verification(): void
    {
        $middleware = new VerifyCsrfToken($this->app);

        $this->assertSame([], $middleware->getExcludedPaths());
    }

    public function test_safe_requests_pass_without_a_csrf_token(): void
    {
        $middleware = new VerifyCsrfToken($this->app);
        $request = Request::create('/form', 'GET');

        $response = $middleware->handle($request, fn (Request $request) => response('continued'));

        $this->assertSame('continued', $response->getContent());
    }

    public function test_unsafe_requests_without_a_valid_token_are_rejected(): void
    {
        $middleware = new VerifyCsrfToken($this->app);
        $request = Request::create('/form', 'POST');

        $this->expectException(TokenMismatchException::class);

        $middleware->handle($request, fn (Request $request) => response('continued'));
    }
}
