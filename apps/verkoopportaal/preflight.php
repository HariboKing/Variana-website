<?php
declare(strict_types=1);
// Installation diagnostics only; automatically unavailable after configuration.
$secure=(in_array(($_SERVER['HTTP_HOST']??''),['variana.nl','www.variana.nl'],true) && ($_SERVER['HTTPS']??'')==='on');
$master=(($_SERVER['HTTP_HOST']??'')==='511774559.swh.strato-hosting.eu');
if (is_file(__DIR__.'/private/config.php') || (!$secure && !$master)) { http_response_code(404); exit; }
header('Content-Type: application/json'); header('Cache-Control: no-store');
echo json_encode(['php'=>PHP_VERSION,'pdo_mysql'=>extension_loaded('pdo_mysql'),'curl'=>extension_loaded('curl'),'openssl'=>extension_loaded('openssl'),'session_handler'=>ini_get('session.save_handler'),'session_auto_start'=>ini_get('session.auto_start'),'private_writable'=>is_writable(__DIR__.'/private')]);
