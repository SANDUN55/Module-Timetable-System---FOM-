<?php

// The PHP server's document root is the compiled frontend only.
$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/');
if (str_starts_with($path, '/api/') || $path === '/up') {
    $_SERVER['SCRIPT_NAME'] = '/index.php';
    $_SERVER['SCRIPT_FILENAME'] = __DIR__.'/../mts-api/public/index.php';
    require $_SERVER['SCRIPT_FILENAME'];
    return;
}
$root = realpath($_SERVER['DOCUMENT_ROOT']);
$file = realpath($root.$path);
if ($file && str_starts_with($file, $root.DIRECTORY_SEPARATOR) && is_file($file)) {
    return false;
}
header('Content-Type: text/html; charset=utf-8');
readfile($root.'/index.html');
