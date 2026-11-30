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

];
