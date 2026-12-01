<?php

namespace Tests\Feature;

use App\Models\AvailabilitySlot;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Middleware\TrustProxies;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/**
 * BUG-01: paginated links must point at the public host the browser used, not
 * at the internal service name behind the proxy (http://backend:8000).
 */
class ProxyUrlGenerationTest extends TestCase
{
    use RefreshDatabase;

    private User $mentor;

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow('2026-12-07 08:00:00');
        $this->mentor = User::factory()->mentor()->create();

        AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-08 10:00')->create();
        AvailabilitySlot::factory()->for($this->mentor, 'mentor')->at('2026-12-09 10:00')->create();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        TrustProxies::flushState();
        parent::tearDown();
    }

    public function test_pagination_links_use_the_forwarded_host(): void
    {
        // As in local Docker: the proxy (TRUSTED_PROXIES) is trusted. Test requests come from 127.0.0.1.
        TrustProxies::at('127.0.0.1');
        TrustProxies::withHeaders(Request::HEADER_X_FORWARDED_FOR | Request::HEADER_X_FORWARDED_HOST | Request::HEADER_X_FORWARDED_PORT | Request::HEADER_X_FORWARDED_PROTO);

        $this->withHeaders([
            'Host' => 'backend:8000',
            'X-Forwarded-Host' => 'localhost:5173',
            'X-Forwarded-Port' => '5173',
            'X-Forwarded-Proto' => 'http',
        ])
            ->getJson("/api/mentors/{$this->mentor->id}/slots?per_page=1")
            ->assertOk()
            ->assertJsonPath('links.next', fn (string $next) => str_starts_with($next, 'http://localhost:5173/api/mentors/'))
            ->assertJsonPath('links.next', fn (string $next) => str_contains($next, 'page=2'))
            ->assertJsonPath('meta.path', 'http://localhost:5173/api/mentors/'.$this->mentor->id.'/slots');
    }

    /**
     * The value docker-compose.yml gives the backend. The file is not mounted in the
     * dev container (only backend/ is), so those tests skip there and run in CI.
     *
     * @return list<string>
     */
    private function composeTrustedProxies(): array
    {
        $file = base_path('../docker-compose.yml');
        if (! is_file($file)) {
            $this->markTestSkipped('docker-compose.yml is not available (running inside the dev container).');
        }

        $this->assertSame(1, preg_match('/TRUSTED_PROXIES:\s*(\S+)/', (string) file_get_contents($file), $m), 'docker-compose.yml must set TRUSTED_PROXIES for the backend');

        return explode(',', $m[1]);
    }

    public function test_links_use_the_public_host_through_the_vite_proxy_with_the_committed_compose_setting(): void
    {
        // The exact value docker-compose.yml gives the backend; the Vite proxy reaches
        // it from a Docker bridge address (here 172.18.0.5), not from 127.0.0.1.
        TrustProxies::at($this->composeTrustedProxies());
        TrustProxies::withHeaders(Request::HEADER_X_FORWARDED_FOR | Request::HEADER_X_FORWARDED_HOST | Request::HEADER_X_FORWARDED_PORT | Request::HEADER_X_FORWARDED_PROTO);

        $this->withServerVariables(['REMOTE_ADDR' => '172.18.0.5'])
            ->withHeaders(['Host' => 'backend:8000', 'X-Forwarded-Host' => 'localhost:5173', 'X-Forwarded-Port' => '5173', 'X-Forwarded-Proto' => 'http'])
            ->getJson("/api/mentors/{$this->mentor->id}/slots?per_page=1")
            ->assertOk()
            ->assertJsonPath('links.next', fn (string $next) => str_starts_with($next, 'http://localhost:5173/api/mentors/'));
    }

    public function test_a_public_address_is_not_trusted_by_the_committed_compose_setting(): void
    {
        TrustProxies::at($this->composeTrustedProxies());
        TrustProxies::withHeaders(Request::HEADER_X_FORWARDED_HOST);

        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.9'])
            ->withHeaders(['Host' => 'backend:8000', 'X-Forwarded-Host' => 'evil.example'])
            ->getJson("/api/mentors/{$this->mentor->id}/slots?per_page=1")
            ->assertOk()
            ->assertJsonPath('links.next', fn (string $next) => ! str_contains($next, 'evil.example'));
    }

    public function test_forwarded_host_is_ignored_when_no_proxy_is_trusted(): void
    {
        $this->withHeaders(['Host' => 'localhost:8000', 'X-Forwarded-Host' => 'evil.example'])
            ->getJson("/api/mentors/{$this->mentor->id}/slots?per_page=1")
            ->assertOk()
            ->assertJsonPath('links.next', fn (string $next) => str_starts_with($next, 'http://localhost:8000/'));
    }

    public function test_pagination_links_fall_back_to_the_request_host(): void
    {
        $this->withHeaders(['Host' => 'localhost:8000'])
            ->getJson("/api/mentors/{$this->mentor->id}/slots?per_page=1")
            ->assertOk()
            ->assertJsonPath('links.next', fn (string $next) => str_starts_with($next, 'http://localhost:8000/api/mentors/'));
    }
}
