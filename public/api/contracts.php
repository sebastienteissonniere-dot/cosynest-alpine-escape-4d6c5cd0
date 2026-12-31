<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/mailer.php';

header("Content-Type: application/json");

function ensure_contract_schema($pdo) {
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    $autoPk = ($driver === 'sqlite') ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';

    $pdo->exec("CREATE TABLE IF NOT EXISTS `app_settings` (
      `setting_key` VARCHAR(100) PRIMARY KEY,
      `setting_value` LONGTEXT NOT NULL,
      `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP
    );");

    $pdo->exec("CREATE TABLE IF NOT EXISTS `guest_signatures` (
      `id` $autoPk,
      `booking_id` VARCHAR(100) NOT NULL,
      `guest_name` VARCHAR(255) NOT NULL,
      `signature_data_url` LONGTEXT NOT NULL,
      `ip_address` VARCHAR(64) NULL,
      `user_agent` VARCHAR(255) NULL,
      `signed_at` DATETIME DEFAULT CURRENT_TIMESTAMP
    );");

    $extraCols = [
        "ALTER TABLE `reservations` ADD COLUMN `guest_address` VARCHAR(255) NULL;",
        "ALTER TABLE `reservations` ADD COLUMN `guest_postcode` VARCHAR(30) NULL;",
        "ALTER TABLE `reservations` ADD COLUMN `guest_city` VARCHAR(100) NULL;",
        "ALTER TABLE `reservations` ADD COLUMN `guest_country` VARCHAR(100) NULL;",
        "ALTER TABLE `reservations` ADD COLUMN `contract_signature_data` LONGTEXT NULL;",
        "ALTER TABLE `reservations` ADD COLUMN `contract_signer_ip` VARCHAR(64) NULL;",
        "ALTER TABLE `guest_signatures` ADD COLUMN `user_agent` VARCHAR(255) NULL;"
    ];
    foreach ($extraCols as $sql) {
        try {
            $pdo->exec($sql);
        } catch (Exception $e) {
            // Column already exists
        }
    }
}

function get_or_create_webhook_token($pdo) {
    $envToken = getenv('BEDS24_WEBHOOK_TOKEN');
    if (!empty($envToken)) {
        return $envToken;
    }

    $stmt = $pdo->prepare("SELECT setting_value FROM app_settings WHERE setting_key = 'pms_webhook_token'");
    $stmt->execute();
    $row = $stmt->fetch();
    if ($row && !empty($row['setting_value'])) {
        return $row['setting_value'];
    }

    $newToken = 'cn_' . bin2hex(random_bytes(16));
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    $sql = ($driver === 'sqlite')
        ? "INSERT OR REPLACE INTO app_settings (setting_key, setting_value, updated_at) VALUES ('pms_webhook_token', ?, CURRENT_TIMESTAMP)"
        : "REPLACE INTO app_settings (setting_key, setting_value, updated_at) VALUES ('pms_webhook_token', ?, CURRENT_TIMESTAMP)";
    $stmtIns = $pdo->prepare($sql);
    $stmtIns->execute([$newToken]);
    return $newToken;
}

function require_admin_auth($pdo) {
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    $token = '';
    if (stripos($authHeader, 'Bearer ') === 0) {
        $token = trim(substr($authHeader, 7));
    } elseif (!empty($_SERVER['HTTP_X_ADMIN_TOKEN'])) {
        $token = trim((string)$_SERVER['HTTP_X_ADMIN_TOKEN']);
    }

    if (empty($token)) {
        http_response_code(401);
        echo json_encode(["status" => "error", "error" => "Authentification administrateur requise."]);
        exit();
    }

    $stmt = $pdo->prepare("SELECT `id`, `role` FROM `admin_users` WHERE `token` = ? LIMIT 1");
    $stmt->execute([$token]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$user || $user['role'] !== 'admin') {
        http_response_code(403);
        echo json_encode(["status" => "error", "error" => "Accès réservé à l'administrateur."]);
        exit();
    }
}

ensure_contract_schema($pdo);

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $action = $_GET['action'] ?? 'get_template';

    if ($action === 'get_template') {
        $stmt = $pdo->prepare("SELECT setting_value, updated_at FROM app_settings WHERE setting_key = 'contract_template'");
        $stmt->execute();
        $row = $stmt->fetch();
        if ($row && !empty($row['setting_value'])) {
            $decoded = json_decode($row['setting_value'], true);
            echo json_encode([
                "status" => "success",
                "template" => $decoded,
                "updatedAt" => $row['updated_at']
            ]);
        } else {
            echo json_encode([
                "status" => "success",
                "template" => null
            ]);
        }
        exit();
    }

    if ($action === 'webhook_config') {
        require_admin_auth($pdo);
        $token = get_or_create_webhook_token($pdo);
        $webhookUrl = "https://chaletcosynest.fr/api/beds24-webhook.php?token=" . urlencode($token);
        echo json_encode([
            "status" => "success",
            "webhookUrl" => $webhookUrl,
            "guestPortalPattern" => "https://chaletcosynest.fr/guest/[BOOKID]"
        ]);
        exit();
    }

    http_response_code(400);
    echo json_encode(["status" => "error", "error" => "Action invalide"]);
    exit();
}

if ($method === 'POST') {
    $body = json_decode(file_get_contents('php://input'), true);
    $action = $body['action'] ?? '';

    if ($action === 'save_template') {
        require_admin_auth($pdo);
        $template = $body['template'] ?? null;
        if (!$template || !is_array($template)) {
            http_response_code(400);
            echo json_encode(["status" => "error", "error" => "Modèle de contrat invalide"]);
            exit();
        }

        $json = json_encode($template, JSON_UNESCAPED_UNICODE);
        $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $sql = ($driver === 'sqlite')
            ? "INSERT OR REPLACE INTO app_settings (setting_key, setting_value, updated_at) VALUES ('contract_template', ?, CURRENT_TIMESTAMP)"
            : "REPLACE INTO app_settings (setting_key, setting_value, updated_at) VALUES ('contract_template', ?, CURRENT_TIMESTAMP)";

        $stmt = $pdo->prepare($sql);
        $stmt->execute([$json]);

        echo json_encode(["status" => "success", "message" => "Modèle enregistré sur le serveur."]);
        exit();
    }

    if ($action === 'sign_contract') {
        $bookingId = trim((string)($body['bookingId'] ?? ''));
        $guestName = trim((string)($body['guestName'] ?? 'Voyageur'));
        $signatureDataUrl = (string)($body['signatureDataUrl'] ?? '');

        if (empty($bookingId) || empty($signatureDataUrl)) {
            http_response_code(400);
            echo json_encode(["status" => "error", "error" => "bookingId et signatureDataUrl obligatoires."]);
            exit();
        }

        // Validate base64 data URL prefix and size limit (~500 KB max)
        if (strpos($signatureDataUrl, 'data:image/png;base64,') !== 0 || strlen($signatureDataUrl) > 600000) {
            http_response_code(400);
            echo json_encode(["status" => "error", "error" => "Format de signature invalide."]);
            exit();
        }

        $clientIp = $_SERVER['HTTP_CF_CONNECTING_IP']
            ?? $_SERVER['HTTP_X_FORWARDED_FOR']
            ?? $_SERVER['REMOTE_ADDR']
            ?? 'unknown';
        if (strpos($clientIp, ',') !== false) {
            $clientIp = trim(explode(',', $clientIp)[0]);
        }
        $userAgent = substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 250);
        $signedAtIso = gmdate('Y-m-d\TH:i:s\Z');
        $signedAtSql = gmdate('Y-m-d H:i:s');

        // 1. Archive signature audit trail
        $stmtSig = $pdo->prepare(
            "INSERT INTO guest_signatures (booking_id, guest_name, signature_data_url, ip_address, user_agent, signed_at) VALUES (?, ?, ?, ?, ?, ?)"
        );
        $stmtSig->execute([$bookingId, $guestName, $signatureDataUrl, $clientIp, $userAgent, $signedAtSql]);

        // 2. Update reservation record
        $stmtUpd = $pdo->prepare(
            "UPDATE reservations SET contract_signed = 1, contract_signed_at = ?, contract_signature_data = ?, contract_signer_ip = ? WHERE booking_id = ?"
        );
        $stmtUpd->execute([$signedAtIso, $signatureDataUrl, $clientIp, $bookingId]);

        // 3. Notify owner via Infomaniak SMTP (best effort)
        $safeGuest = htmlspecialchars($guestName, ENT_QUOTES, 'UTF-8');
        $safeBooking = htmlspecialchars($bookingId, ENT_QUOTES, 'UTF-8');
        $safeIp = htmlspecialchars($clientIp, ENT_QUOTES, 'UTF-8');
        $dateFr = (new DateTime('now', new DateTimeZone('Europe/Paris')))->format('d/m/Y à H:i:s');

        $htmlNotif = "
        <!DOCTYPE html>
        <html lang='fr'>
        <head><meta charset='UTF-8'></head>
        <body style='font-family:Helvetica,Arial,sans-serif;background:#f8fafc;padding:20px;color:#1e293b;'>
          <div style='max-width:600px;margin:0 auto;background:#fff;border-radius:16px;padding:28px;border:1px solid #e2e8f0;'>
            <h2 style='margin:0 0 8px;color:#0f172a;'>Contrat de location signé — Chalet CosyNest</h2>
            <p style='margin:0 0 18px;color:#475569;font-size:14px;'>Un locataire vient de signer électroniquement son contrat sur le portail voyageur.</p>
            <div style='background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:16px;font-size:14px;line-height:1.6;'>
              <strong>Locataire :</strong> {$safeGuest}<br>
              <strong>Référence :</strong> {$safeBooking}<br>
              <strong>Horodatage :</strong> {$dateFr} (heure de Paris)<br>
              <strong>Adresse IP :</strong> {$safeIp}
            </div>
            <p style='text-align:center;margin-top:20px;'>
              <a href='https://chaletcosynest.fr/backoffice/contracts?filter=signed' style='display:inline-block;background:#4f46e5;color:#fff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:bold;font-size:14px;'>Voir dans le Backoffice Contrats</a>
            </p>
          </div>
        </body>
        </html>";

        send_php_email(
            "contact@chaletcosynest.fr",
            "[CosyNest] Contrat signé par {$guestName} (Réf. {$bookingId})",
            $htmlNotif
        );

        echo json_encode([
            "status" => "success",
            "signedAt" => $signedAtIso,
            "ipAddress" => $clientIp
        ]);
        exit();
    }
}

http_response_code(400);
echo json_encode(["status" => "error", "error" => "Action invalide"]);
