<?php

namespace Tests\Unit\Exceptions;

use App\Exceptions\Handler;
use ReflectionProperty;
use Tests\TestCase;

/** Covers Fleetbase's validation-input redaction configuration. */
class HandlerTest extends TestCase
{
    public function test_sensitive_validation_inputs_are_never_flashed(): void
    {
        $handler = new Handler($this->app);
        $property = new ReflectionProperty($handler, 'dontFlash');

        $this->assertSame(
            ['current_password', 'password', 'password_confirmation'],
            $property->getValue($handler)
        );
    }

    public function test_non_sensitive_validation_inputs_are_not_added_to_the_redaction_list(): void
    {
        $handler = new Handler($this->app);
        $property = new ReflectionProperty($handler, 'dontFlash');
        $dontFlash = $property->getValue($handler);

        $this->assertNotContains('email', $dontFlash);
        $this->assertNotContains('name', $dontFlash);
    }
}
