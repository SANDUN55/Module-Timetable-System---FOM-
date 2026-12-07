<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpKernel\Exception\HttpException;

/** Only verifies credentials. Account identity and all authorization stay in MTS. */
class ExternalAuthentication
{
    public function authenticate(string $username, string $password): bool
    {
        if ($username === '' || $password === '' || str_contains($username, "\0") || str_contains($password, "\0")) return false;
        return match (config('external_auth.driver')) {
            'http' => $this->http($username, $password),
            'ldap' => $this->ldap($username, $password),
            default => $this->unavailable(),
        };
    }

    private function http(string $username, string $password): bool
    {
        $settings = config('external_auth.http');
        $url = $settings['url'] ?? '';
        if (!filter_var($url, FILTER_VALIDATE_URL) || !in_array(parse_url($url, PHP_URL_SCHEME), ['https', 'http'], true)) $this->unavailable();
        // Plain HTTP is only allowed on the local development machine.
        if (parse_url($url, PHP_URL_SCHEME) !== 'https' && !in_array(parse_url($url, PHP_URL_HOST), ['localhost', '127.0.0.1', '::1'], true)) $this->unavailable();
        $client = Http::acceptJson()->timeout(max(1, config('external_auth.timeout')))
            ->connectTimeout(max(1, config('external_auth.timeout')))->withoutRedirecting();
        if ($settings['token'] ?? null) $client = $client->withToken($settings['token']);
        if ($settings['as_form'] ?? false) $client = $client->asForm();
        try {
            $response = $client->post($url, [
                $settings['username_field'] => $username,
                $settings['password_field'] => $password,
            ]);
        } catch (ConnectionException $exception) {
            $this->unavailable();
        }
        if (in_array($response->status(), [401, 403], true)) return false;
        if (!$response->successful()) $this->unavailable();
        $data = $response->json();
        if (!is_array($data)) $this->unavailable();
        if (($data['loginStatus'] ?? null) === true) return true;
        if (($data['loginStatus'] ?? null) === false || ($data['state'] ?? null) === false) return false;
        $this->unavailable();
    }

    /** Same bind/search contract as ExpLdap::user_auth, with escaped searches and bounded connections. */
    private function ldap(string $username, string $password): bool
    {
        $settings = config('external_auth.ldap');
        if (!function_exists('ldap_connect') || empty($settings['url']) || empty($settings['base_dn']) || empty($settings['domain'])) $this->unavailable();
        $scheme = parse_url($settings['url'], PHP_URL_SCHEME);
        if (!in_array($scheme, ['ldap', 'ldaps'], true)) $this->unavailable();
        $connection = @ldap_connect($settings['url']);
        if (!$connection) $this->unavailable();
        try {
            ldap_set_option($connection, LDAP_OPT_PROTOCOL_VERSION, 3);
            ldap_set_option($connection, LDAP_OPT_REFERRALS, 0);
            ldap_set_option($connection, LDAP_OPT_NETWORK_TIMEOUT, max(1, config('external_auth.timeout')));
            if (defined('LDAP_OPT_TIMEOUT')) ldap_set_option($connection, LDAP_OPT_TIMEOUT, max(1, config('external_auth.timeout')));
            ldap_set_option($connection, LDAP_OPT_TIMELIMIT, max(1, config('external_auth.timeout')));
            if ($scheme === 'ldap' && ($settings['start_tls'] ?? true) && !@ldap_start_tls($connection)) $this->unavailable();
            if (!@ldap_bind($connection, $username . '@' . $settings['domain'], $password)) {
                if (ldap_errno($connection) === 49) return false;
                $this->unavailable();
            }
            $result = @ldap_search($connection, $settings['base_dn'],
                '(sAMAccountName=' . ldap_escape($username, '', LDAP_ESCAPE_FILTER) . ')', ['sn'], 0, 2, max(1, config('external_auth.timeout')));
            if (!$result) $this->unavailable();
            $entries = ldap_get_entries($connection, $result);
            return $entries['count'] === 1 && isset($entries[0]['sn'][0]);
        } finally {
            @ldap_unbind($connection);
        }
    }

    private function unavailable(): never
    {
        throw new HttpException(503, 'External authentication is unavailable. Please try again later or contact the administrator.');
    }
}
