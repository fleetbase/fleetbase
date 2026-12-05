<?php

namespace Tests\Unit\Http\Middleware;

use App\Http\Middleware\VerifyCsrfToken;
use Illuminate\Encryption\Encrypter;
use Illuminate\Http\Request;
use Illuminate\Session\TokenMismatchException;
use Tests\TestCase;

/** Covers the API's CSRF middleware defaults and unsafe-method enforcement. */
class VerifyCsrfTokenTest extends TestCase
{
    private function middleware(): VerifyCsrfToken
    {
        return new class(
            $this->app,
            new Encrypter(random_bytes(32), 'AES-256-CBC')
        ) extends VerifyCsrfToken {
            protected function runningUnitTests(): bool
            {
                return false;
            }
        };
    }

    private function requestWithSession(string $method): Request
    {
        $request = Request::create('/form', $method);
        $session = $this->app['session']->driver();
        $session->start();
        $request->setLaravelSession($session);

        return $request;
    }

    public function test_no_request_paths_are_excluded_from_csrf_verification(): void
    {
        $this->assertSame([], $this->middleware()->getExcludedPaths());
    }

    public function test_safe_requests_pass_without_a_csrf_token(): void
    {
        $response = $this->middleware()->handle(
            $this->requestWithSession('GET'),
            fn (Request $request) => response('continued')
        );

        $this->assertSame('continued', $response->getContent());
    }

    public function test_unsafe_requests_without_a_valid_token_are_rejected(): void
    {
        $this->expectException(TokenMismatchException::class);

        $this->middleware()->handle(
            $this->requestWithSession('POST'),
            fn (Request $request) => response('continued')
        );
    }
}
