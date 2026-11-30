<?php

use App\Http\Controllers\Api\Auth\AuthController;
use App\Http\Controllers\Api\Auth\CurrentUserController;
use App\Http\Controllers\Api\Availability\MentorSlotsController;
use App\Http\Controllers\Api\Availability\MySlotsController;
use App\Http\Controllers\Api\Booking\BookingController;
use App\Http\Controllers\Api\Booking\MentorBookingController;
use App\Http\Controllers\Api\Profile\MyProfileController;
use App\Http\Controllers\Api\Profile\PublicProfileController;
use App\Http\Controllers\Api\Search\MentorSearchController;
use Illuminate\Support\Facades\Route;

// API contract: docs/api.md

// Auth (Sanctum SPA cookie auth, email + password only)
Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:register');
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:login');
Route::post('/logout', [AuthController::class, 'logout'])->middleware('auth:sanctum');

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/user', [CurrentUserController::class, 'show']);
    Route::patch('/user', [CurrentUserController::class, 'update']);

    // Own profile (card 03)
    Route::get('/profile', [MyProfileController::class, 'show']);
    Route::match(['put', 'patch'], '/profile', [MyProfileController::class, 'update']);

    // Own agenda, mentors only (card 04)
    Route::middleware('role:mentor')->prefix('/me/slots')->group(function () {
        Route::get('/', [MySlotsController::class, 'index']);
        Route::post('/', [MySlotsController::class, 'store']);
        Route::patch('/{slot}', [MySlotsController::class, 'update'])->whereNumber('slot');
        Route::delete('/{slot}', [MySlotsController::class, 'destroy'])->whereNumber('slot');
    });

    // Bookings and sessions, mentee only (card 06)
    Route::middleware('role:mentee')->prefix('/bookings')->group(function () {
        Route::get('/', [BookingController::class, 'index']);
        Route::post('/', [BookingController::class, 'store'])->middleware('throttle:booking');
    });

    // Either party in a session may cancel; the policy restricts it to the two of them.
    Route::delete('/bookings/{booking}', [BookingController::class, 'destroy'])
        ->middleware('role:mentee,mentor')
        ->whereNumber('booking');

    // The mentor's bookings, so they can see and cancel a session (card 06)
    Route::middleware('role:mentor')->get('/me/bookings', [MentorBookingController::class, 'index']);
});

// Public profiles: mentors visible to everyone, mentees to signed-in users (card 03)
Route::get('/users/{id}/profile', [PublicProfileController::class, 'show'])
    ->whereNumber('id')->middleware('throttle:public');

// A mentor's open, upcoming slots, public (card 04)
Route::get('/mentors/{mentor}/slots', [MentorSlotsController::class, 'index'])
    ->whereNumber('mentor')->middleware('throttle:public');

// Search bookable mentors and their open slots, public (card 05)
Route::get('/mentors', MentorSearchController::class)->middleware('throttle:public');
