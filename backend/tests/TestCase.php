<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use RuntimeException;

abstract class TestCase extends BaseTestCase
{
    /** The Vite dev server origin: Sanctum treats it as the stateful SPA. */
    protected const SPA_ORIGIN = 'http://localhost:5173';

    protected function setUp(): void
    {
        parent::setUp();

        // Behave like the SPA by default so Sanctum starts a session (cookie auth).
        $this->withHeaders([
            'Accept' => 'application/json',
            'Origin' => self::SPA_ORIGIN,
            'Referer' => self::SPA_ORIGIN.'/',
        ]);
    }

    /**
     * Safety net: refuse to run (and let RefreshDatabase wipe) anything but an
     * in-memory SQLite database, e.g. the dev database in the Docker volume.
     */
    protected function refreshApplication(): void
    {
        parent::refreshApplication();

        $connection = config('database.default');
        $database = config("database.connections.{$connection}.database");

        if ($connection !== 'sqlite' || $database !== ':memory:') {
            throw new RuntimeException("Tests must use in-memory SQLite, got [{$connection}] {$database}. Check phpunit.xml.");
        }
    }
}
