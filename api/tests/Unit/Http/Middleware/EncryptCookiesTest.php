<?php

namespace Tests\Unit\Http\Middleware;

use App\Http\Middleware\EncryptCookies;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Tests\TestCase;

/** Covers application cookie-encryption middleware behavior. */
class EncryptCookiesTest extends TestCase
{
    public function test_response_cookies_are_encrypted_and_decrypted(): void
    {
        $middleware = new EncryptCookies($this->app['encrypter']);
        $request = Request::create('/');

        $response = $middleware->handle($request, function (Request $request) {
            $response = new Response('ok');
            $response->headers->setCookie(cookie('session_probe', 'plain-value'));

            return $response;
        });

        $cookie = $response->headers->getCookies()[0];

        $this->assertNotSame('plain-value', $cookie->getValue());
        $this->assertSame(
            'plain-value',
            $middleware->decryptCookie($cookie->getName(), $cookie->getValue())
        );
    }

    public function test_no_application_cookie_names_are_excluded_from_encryption(): void
    {
        $middleware = new EncryptCookies($this->app['encrypter']);

        $this->assertSame([], $middleware->getExcept());
    }
}
