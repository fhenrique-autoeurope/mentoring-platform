<?php

return [

    /*
    | Currency of all displayed prices (ISO 4217). Prices are stored as integer
    | minor units (cents). PROVISIONAL: the currency is an open product decision
    | (Trello card 21); EUR is a placeholder until it is decided.
    */
    'currency' => env('MARKETPLACE_CURRENCY', 'EUR'),

];
