<?php

/*
| Reverse proxies whose X-Forwarded-* headers are trusted. Read by Laravel's
| TrustProxies middleware at request time, so both a real environment variable
| and a line in .env work. Empty (default) = trust none.
*/
return [
    'proxies' => array_values(array_filter(array_map('trim', explode(',', (string) env('TRUSTED_PROXIES', ''))))),
];
