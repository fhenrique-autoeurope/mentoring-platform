<?php

namespace Tests\Feature;

use App\Models\AvailabilitySlot;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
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
        parent::tearDown();
    }

    public function test_pagination_links_use_the_forwarded_host(): void
    {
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

    public function test_pagination_links_fall_back_to_the_request_host(): void
    {
        $this->withHeaders(['Host' => 'localhost:8000'])
            ->getJson("/api/mentors/{$this->mentor->id}/slots?per_page=1")
            ->assertOk()
            ->assertJsonPath('links.next', fn (string $next) => str_starts_with($next, 'http://localhost:8000/api/mentors/'));
    }
}
