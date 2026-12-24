<?php
declare(strict_types=1);
if (!defined('VARIANA_BOOT')) { http_response_code(404); exit; }

function install_schema(PDO $db): void {
    $mysql = $db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql';
    $tail = $mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin' : '';
    $tables = [
        'users' => 'id VARCHAR(48) PRIMARY KEY, email VARCHAR(254) NOT NULL UNIQUE, name VARCHAR(120) NOT NULL, role VARCHAR(16) NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at BIGINT NOT NULL',
        'login_codes' => 'id VARCHAR(48) PRIMARY KEY, user_id VARCHAR(48) NOT NULL, code_hash VARCHAR(64) NOT NULL, browser_hash VARCHAR(64) NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, expires_at BIGINT NOT NULL, consumed_at BIGINT NULL',
        'rate_limits' => 'id VARCHAR(64) PRIMARY KEY, hits INTEGER NOT NULL, expires_at BIGINT NOT NULL',
        'vouchers' => 'id VARCHAR(48) PRIMARY KEY, seller_id VARCHAR(48) NOT NULL, issue_id VARCHAR(48) NOT NULL UNIQUE, code_hash VARCHAR(64) NOT NULL UNIQUE, code_cipher TEXT NULL, state VARCHAR(20) NOT NULL, claim_hash VARCHAR(64) NULL, claim_until BIGINT NULL, case_id VARCHAR(48) NULL, recipient_email VARCHAR(254) NULL, mail_status VARCHAR(20) NULL, created_at BIGINT NOT NULL, used_at BIGINT NULL',
        'cases' => 'id VARCHAR(48) PRIMARY KEY, request_id VARCHAR(48) NOT NULL UNIQUE, voucher_id VARCHAR(48) NOT NULL, seller_id VARCHAR(48) NOT NULL, claim_hash VARCHAR(64) NOT NULL, payload_hash VARCHAR(64) NOT NULL, customer_name VARCHAR(120) NOT NULL, customer_email VARCHAR(254) NOT NULL, organisation VARCHAR(200) NOT NULL, title VARCHAR(800) NOT NULL, description MEDIUMTEXT NOT NULL, state VARCHAR(20) NOT NULL, agent_id VARCHAR(80) NOT NULL, agent_version INTEGER NOT NULL, session_id VARCHAR(80) NULL UNIQUE, provider_request_id VARCHAR(180) NULL, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL',
        'sales' => 'id VARCHAR(48) PRIMARY KEY, voucher_id VARCHAR(48) NOT NULL UNIQUE, case_id VARCHAR(48) NOT NULL UNIQUE, seller_id VARCHAR(48) NOT NULL, created_at BIGINT NOT NULL',
        'audit' => 'id VARCHAR(48) PRIMARY KEY, actor_id VARCHAR(48) NOT NULL, action VARCHAR(40) NOT NULL, target_id VARCHAR(80) NOT NULL, created_at BIGINT NOT NULL',
    ];
    foreach ($tables as $name => $columns) $db->exec("CREATE TABLE IF NOT EXISTS vp_$name ($columns)$tail");
    foreach (['randy@variana.nl' => ['Randy', 'admin'], 'simone@variana.nl' => ['Simone', 'seller']] as $email => [$name, $role]) {
        $check = $db->prepare('SELECT id FROM vp_users WHERE email = ?'); $check->execute([$email]);
        if (!$check->fetchColumn()) $db->prepare('INSERT INTO vp_users (id,email,name,role,active,created_at) VALUES (?,?,?,?,1,?)')->execute([uid('usr'),$email,$name,$role,time()]);
    }
}
