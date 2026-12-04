<?php

namespace Tests\Unit\Http\Middleware;

use App\Http\Middleware\EncryptCookies;
use Illuminate\Encryption\Encrypter;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Tests\TestCase;

/** Covers application cookie-encryption middleware behavior. */
class EncryptCookiesTest extends TestCase
{
    private function middleware(): EncryptCookies
    {
        return new class(new Encrypter(random_bytes(32), 'AES-256-CBC')) extends EncryptCookies {
            public function decryptForTest(string $name, string $value): ?string
            {
                return $this->decryptCookie($name, $value);
            }

            /** @return array<int, string> */
            public function excludedCookies(): array
            {
                return $this->except;
            }
        };
    }

    public function test_response_cookies_are_encrypted_and_decrypted(): void
    {
        $middleware = $this->middleware();
        $request = Request::create('/');

        $response = $middleware->handle($request, function (Request $request) {
            $response = new Response('ok');
            $response->headers->setCookie(cookie('session_probe', 'plain-value'));

            return $response;
        });

        $cookie = $response->headers->getCookies()[0];

        $this->assertNotSame('plain-value', $cookie->getValue());
        $this->assertStringEndsWith(
            '|plain-value',
            $middleware->decryptForTest($cookie->getName(), $cookie->getValue())
        );
    }

    public function test_no_application_cookie_names_are_excluded_from_encryption(): void
    {
        $this->assertSame([], $this->middleware()->excludedCookies());
    }
}
