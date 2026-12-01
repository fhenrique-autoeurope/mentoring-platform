<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Middleware\TrustProxies;
use Illuminate\Http\Request;
use Tests\TestCase;

/** Per-IP throttles must not be bypassable with a spoofed X-Forwarded-For. */
class TrustedProxyThrottleTest extends TestCase
{
    use RefreshDatabase;

    private const PEER = '203.0.113.9';

    protected function tearDown(): void
    {
        TrustProxies::flushState();
        parent::tearDown();
    }

    private function trust(array|string $proxies): void
    {
        TrustProxies::at($proxies);
        TrustProxies::withHeaders(Request::HEADER_X_FORWARDED_FOR);
    }

    private function login(string $forwardedFor): int
    {
        return $this->withServerVariables(['REMOTE_ADDR' => self::PEER])
            ->withHeader('X-Forwarded-For', $forwardedFor)
            ->postJson('/api/login', ['email' => 'nobody@example.com', 'password' => 'wrong-password'])
            ->getStatusCode();
    }

    public function test_untrusted_source_cannot_dodge_the_ip_throttle_by_spoofing_the_header(): void
    {
        $this->trust([]);

        $statuses = [];
        for ($i = 1; $i <= 25; $i++) {
            $statuses[] = $this->login("198.51.100.{$i}");
        }

        $this->assertContains(429, $statuses, 'Each spoofed address must not get its own throttle bucket.');
    }

    public function test_trusted_proxy_gives_each_real_client_its_own_bucket(): void
    {
        $this->trust(self::PEER);

        for ($i = 1; $i <= 25; $i++) {
            $this->assertNotSame(429, $this->login("198.51.100.{$i}"));
        }
    }

    public function test_trusted_proxy_still_throttles_one_real_client(): void
    {
        $this->trust(self::PEER);

        $statuses = [];
        for ($i = 1; $i <= 25; $i++) {
            $statuses[] = $this->login('198.51.100.77');
        }

        $this->assertContains(429, $statuses);
    }
}
