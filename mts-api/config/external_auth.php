<?php

return [
    'driver' => env('EXTERNAL_AUTH_DRIVER', 'ldap'),
    'timeout' => (int) env('EXTERNAL_AUTH_TIMEOUT', 8),
    'http' => [
        'url' => env('EXTERNAL_AUTH_URL'),
        'token' => env('EXTERNAL_AUTH_TOKEN'),
        'username_field' => env('EXTERNAL_AUTH_USERNAME_FIELD', 'username'),
        'password_field' => env('EXTERNAL_AUTH_PASSWORD_FIELD', 'password'),
        'as_form' => env('EXTERNAL_AUTH_AS_FORM', false),
    ],
    'ldap' => [
        'url' => env('LDAP_URL'),
        'base_dn' => env('LDAP_BASE_DN'),
        'domain' => env('LDAP_DOMAIN'),
        'start_tls' => env('LDAP_START_TLS', true),
    ],
];
