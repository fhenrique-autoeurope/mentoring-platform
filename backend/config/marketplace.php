<?php

return [

    /*
    | Currency of all displayed prices (ISO 4217). Prices are stored as integer
    | minor units (cents). PROVISIONAL: the currency is an open product decision
    | (Trello card 21); EUR is a placeholder until it is decided.
    */
    'currency' => env('MARKETPLACE_CURRENCY', 'EUR'),

    /*
    | Availability slot rules (card 04). PROVISIONAL until the booking rules
    | decision (card 21): minimum/maximum slot length and how far ahead slots
    | can be published.
    */
    'slots' => [
        'min_minutes' => (int) env('SLOT_MIN_MINUTES', 15),
        'max_minutes' => (int) env('SLOT_MAX_MINUTES', 12 * 60),
        'max_days_ahead' => (int) env('SLOT_MAX_DAYS_AHEAD', 365),
    ],

    /*
    | Booking rules (PROVISIONAL, from the product owner; card 21). A request
    | books whole slots of one mentor, up to `max_contiguous_minutes` in total;
    | each slot becomes its own booking with a price snapshot in `currency`.
    | Booking snapshots are BRL as decided by the product owner; the display
    | currency above stays separate until the product decision is published.
    */
    'bookings' => [
        'max_contiguous_minutes' => (int) env('BOOKING_MAX_CONTIGUOUS_MINUTES', 3 * 60),
        'cancel_before_hours' => (int) env('BOOKING_CANCEL_BEFORE_HOURS', 24),
        'currency' => env('BOOKING_CURRENCY', 'BRL'),
    ],

];
