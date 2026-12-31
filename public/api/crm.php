<?php
require_once __DIR__ . '/config.php';

header("Content-Type: application/json");
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// Ensure database tables exist automatically
try {
    $pdo->exec("CREATE TABLE IF NOT EXISTS `prospects` (
      `id` VARCHAR(100) PRIMARY KEY,
      `name` VARCHAR(255) NOT NULL,
      `email` VARCHAR(255) NOT NULL,
      `phone` VARCHAR(50) NULL,
      `source` VARCHAR(100) DEFAULT 'Formulaire Web',
      `status_tag` VARCHAR(50) DEFAULT 'Nouveau Prospect',
      `notes` TEXT NULL,
      `created_at` DATE NOT NULL
    );");

    $pdo->exec("CREATE TABLE IF NOT EXISTS `email_campaigns` (
      `id` VARCHAR(100) PRIMARY KEY,
      `title` VARCHAR(255) NOT NULL,
      `subject` VARCHAR(255) NOT NULL,
      `target_segment` VARCHAR(50) NOT NULL,
      `promo_code` VARCHAR(50) NULL,
      `custom_body` TEXT NULL,
      `status` VARCHAR(50) DEFAULT 'draft',
      `created_date` DATE NOT NULL,
      `recipients_count` INT DEFAULT 0,
      `open_rate_percent` INT DEFAULT 0,
      `click_rate_percent` INT DEFAULT 0,
      `revenue_generated` DECIMAL(10,2) DEFAULT 0
    );");

    // Add custom_body column dynamically if missing
    try {
        $pdo->exec("ALTER TABLE `email_campaigns` ADD COLUMN `custom_body` TEXT NULL;");
    } catch (Exception $e) {}
} catch (Exception $e) {
    // Silent catch
}

function read_smtp_response($fp) {
    $response = "";
    while (!feof($fp)) {
        $line = fgets($fp, 512);
        if ($line === false) break;
        $response .= $line;
        if (strlen($line) >= 4 && (substr($line, 3, 1) === ' ' || substr($line, 3, 1) === "\r" || substr($line, 3, 1) === "\n")) {
            break;
        }
    }
    return $response;
}

function sanitize_header_value($value) {
    return trim(str_replace(["\r", "\n"], '', (string)$value));
}

function send_php_email($toEmail, $subject, $htmlBody, $senderEmail = "contact@chaletcosynest.fr", $senderName = "Chalet CosyNest", $replyTo = null) {
    $toEmail = sanitize_header_value($toEmail);
    $senderEmail = sanitize_header_value($senderEmail);
    $senderName = sanitize_header_value($senderName);
    $cleanSubject = sanitize_header_value($subject);
    $replyToEmail = ($replyTo && filter_var($replyTo, FILTER_VALIDATE_EMAIL)) ? sanitize_header_value($replyTo) : $senderEmail;

    $encodedSubject = '=?UTF-8?B?' . base64_encode($cleanSubject) . '?=';
    $encodedSenderName = '=?UTF-8?B?' . base64_encode($senderName) . '?=';
    $encodedBody = chunk_split(base64_encode($htmlBody));
    $messageId = '<' . bin2hex(random_bytes(12)) . '@chaletcosynest.fr>';
    $dateHeader = date('r');

    $headers  = "Date: {$dateHeader}\r\n";
    $headers .= "Message-ID: {$messageId}\r\n";
    $headers .= "MIME-Version: 1.0\r\n";
    $headers .= "Content-Type: text/html; charset=UTF-8\r\n";
    $headers .= "Content-Transfer-Encoding: base64\r\n";
    $headers .= "From: {$encodedSenderName} <{$senderEmail}>\r\n";
    $headers .= "Reply-To: <{$replyToEmail}>\r\n";
    $headers .= "Return-Path: <{$senderEmail}>\r\n";
    $headers .= "X-Mailer: PHP/" . phpversion() . " (Infomaniak ChaletCosyNest)\r\n";

    $lastSmtpError = "";

    // 1. Direct Socket SMTP to Infomaniak local MTA
    if (function_exists('fsockopen')) {
        $hosts = ['127.0.0.1', 'localhost', 'mail.infomaniak.com'];
        $ports = [25, 587];

        foreach ($hosts as $host) {
            foreach ($ports as $port) {
                $fp = @fsockopen($host, $port, $errno, $errstr, 2);
                if (!$fp) {
                    $lastSmtpError = "{$host}:{$port} connect failed: {$errstr}";
                    continue;
                }

                stream_set_timeout($fp, 5);

                $banner = read_smtp_response($fp);
                if (substr($banner, 0, 3) !== '220') {
                    $lastSmtpError = "{$host}:{$port} banner: " . trim($banner);
                    fclose($fp);
                    continue;
                }

                fputs($fp, "EHLO " . ($_SERVER['SERVER_NAME'] ?? 'chaletcosynest.fr') . "\r\n");
                $ehloResp = read_smtp_response($fp);
                if (substr($ehloResp, 0, 3) !== '250') {
                    fputs($fp, "HELO " . ($_SERVER['SERVER_NAME'] ?? 'chaletcosynest.fr') . "\r\n");
                    read_smtp_response($fp);
                }

                fputs($fp, "MAIL FROM:<{$senderEmail}>\r\n");
                $mailResp = read_smtp_response($fp);
                if (substr($mailResp, 0, 3) !== '250') {
                    $lastSmtpError = "{$host}:{$port} MAIL FROM: " . trim($mailResp);
                    fclose($fp);
                    continue;
                }

                fputs($fp, "RCPT TO:<{$toEmail}>\r\n");
                $rcptResp = read_smtp_response($fp);
                if (substr($rcptResp, 0, 3) !== '250') {
                    $lastSmtpError = "{$host}:{$port} RCPT TO: " . trim($rcptResp);
                    fclose($fp);
                    continue;
                }

                fputs($fp, "DATA\r\n");
                $dataStartResp = read_smtp_response($fp);
                if (substr($dataStartResp, 0, 3) !== '354') {
                    $lastSmtpError = "{$host}:{$port} DATA: " . trim($dataStartResp);
                    fclose($fp);
                    continue;
                }

                fputs($fp, "To: <{$toEmail}>\r\n");
                fputs($fp, "Subject: {$encodedSubject}\r\n");
                fputs($fp, $headers);
                fputs($fp, "\r\n");
                fputs($fp, $encodedBody);
                fputs($fp, "\r\n.\r\n");

                $dataEndResp = read_smtp_response($fp);
                fputs($fp, "QUIT\r\n");
                read_smtp_response($fp);
                fclose($fp);

                if (substr($dataEndResp, 0, 3) === '250') {
                    return ["success" => true, "method" => "smtp_socket_{$host}:{$port}"];
                }
                $lastSmtpError = "{$host}:{$port} DATA end: " . trim($dataEndResp);
            }
        }
    }

    // 2. Fallback to native mail() function if available
    if (function_exists('mail')) {
        $res = @mail($toEmail, $encodedSubject, $encodedBody, $headers, "-f{$senderEmail}");
        if ($res) return ["success" => true, "method" => "native_mail_envelope"];
        $res2 = @mail($toEmail, $encodedSubject, $encodedBody, $headers);
        if ($res2) return ["success" => true, "method" => "native_mail"];
    }

    return ["success" => false, "error" => "Aucune connexion SMTP n'a pu livrer le mail.", "smtp_detail" => $lastSmtpError];
}

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $action = $_GET['action'] ?? 'all';

    if ($action === 'diag') {
        $targets = [
            'mail.infomaniak.com:587',
            'mail.infomaniak.com:465',
            'mail.infomaniak.com:25',
            'smtp.infomaniak.com:587',
            'smtp.infomaniak.com:465',
            '127.0.0.1:25',
            'localhost:25'
        ];
        $results = [];
        foreach ($targets as $target) {
            list($host, $port) = explode(':', $target);
            $start = microtime(true);
            $fp = @fsockopen($host, (int)$port, $errno, $errstr, 1);
            $time = round((microtime(true) - $start) * 1000, 2);
            if ($fp) {
                fclose($fp);
                $results[$target] = "OPEN ({$time}ms)";
            } else {
                $results[$target] = "CLOSED/TIMEOUT ({$time}ms: $errstr)";
            }
        }
        echo json_encode([
            "status" => "success",
            "disabled_functions" => ini_get('disable_functions'),
            "smtp_tests" => $results
        ], JSON_PRETTY_PRINT);
        exit();
    }

    if ($action === 'get_prospects') {
        $stmt = $pdo->query("SELECT * FROM prospects ORDER BY created_at DESC");
        $rows = $stmt->fetchAll();
        $prospects = array_map(function($r) {
            return [
                "id" => $r['id'],
                "name" => $r['name'],
                "email" => $r['email'],
                "phone" => $r['phone'] ?? 'N/A',
                "source" => $r['source'] ?? 'Formulaire Web',
                "statusTag" => $r['status_tag'] ?? 'Nouveau Prospect',
                "notes" => $r['notes'] ?? '',
                "createdAt" => $r['created_at'],
                "tags" => ["Prospect", $r['source'] ?? 'Web']
            ];
        }, $rows);
        echo json_encode(["status" => "success", "data" => $prospects]);
        exit();
    }

    if ($action === 'get_campaigns') {
        $stmt = $pdo->query("SELECT * FROM email_campaigns ORDER BY created_date DESC");
        $rows = $stmt->fetchAll();
        $campaigns = array_map(function($r) {
            return [
                "id" => $r['id'],
                "title" => $r['title'],
                "subject" => $r['subject'],
                "targetSegment" => $r['target_segment'],
                "templateId" => "promo_15_direct",
                "promoCode" => $r['promo_code'] ?? '',
                "customBody" => $r['custom_body'] ?? null,
                "status" => $r['status'] ?? 'draft',
                "createdDate" => $r['created_date'],
                "sentDate" => $r['created_date'],
                "recipientsCount" => (int)($r['recipients_count'] ?? 0),
                "openRatePercent" => (int)($r['open_rate_percent'] ?? 0),
                "clickRatePercent" => (int)($r['click_rate_percent'] ?? 0),
                "revenueGenerated" => (float)($r['revenue_generated'] ?? 0)
            ];
        }, $rows);
        echo json_encode(["status" => "success", "data" => $campaigns]);
        exit();
    }

    echo json_encode(["status" => "success", "message" => "CRM API Infomaniak BDD actif", "sender" => "contact@chaletcosynest.fr"]);
    exit();
}

if ($method === 'POST') {
    $body = json_decode(file_get_contents('php://input'), true);
    $action = $body['action'] ?? 'dispatch_campaign';

    if ($action === 'early_access_signup') {
        // Basic honeypot anti-spam check
        if (!empty($body['website'])) {
            echo json_encode([
                "status" => "success",
                "emailSent" => true,
                "message" => "Inscription enregistrée."
            ]);
            exit();
        }

        $prospectEmail = trim((string)($body['email'] ?? ''));
        $language = ($body['language'] ?? 'fr') === 'en' ? 'EN' : 'FR';

        if (empty($prospectEmail) || !filter_var($prospectEmail, FILTER_VALIDATE_EMAIL)) {
            http_response_code(400);
            echo json_encode([
                "status" => "error",
                "emailSent" => false,
                "error" => "Adresse e-mail invalide."
            ]);
            exit();
        }

        try {
            $parisTz = new DateTimeZone('Europe/Paris');
            $nowParis = new DateTime('now', $parisTz);
            $dateFormatted = $nowParis->format('d/m/Y à H:i:s');
            $dateSql = $nowParis->format('Y-m-d');
        } catch (Exception $e) {
            $dateFormatted = date('d/m/Y à H:i:s');
            $dateSql = date('Y-m-d');
        }

        $recipientOwner = "contact@chaletcosynest.fr";
        $senderEmail = "contact@chaletcosynest.fr";
        $senderName = "Chalet CosyNest";
        $subject = "[CosyNest 2027] Demande d'alerte réservation début 2027 : {$prospectEmail}";

        $safeEmail = htmlspecialchars($prospectEmail, ENT_QUOTES, 'UTF-8');
        $safeDate = htmlspecialchars($dateFormatted, ENT_QUOTES, 'UTF-8');
        $mailtoReply = 'mailto:' . rawurlencode($prospectEmail) . '?subject=' . rawurlencode('Chalet CosyNest - Ouverture des réservations début 2027');

        $htmlBody = "
        <!DOCTYPE html>
        <html lang='fr'>
        <head>
          <meta charset='UTF-8'>
          <style>
            body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #1e293b; margin: 0; padding: 20px; }
            .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; padding: 32px; border: 1px solid #e2e8f0; }
            .header { text-align: center; border-bottom: 1px solid #f1f5f9; padding-bottom: 20px; }
            .title { font-size: 24px; font-weight: bold; color: #0f172a; margin: 0; }
            .subtitle { color: #64748b; font-size: 14px; margin-top: 4px; }
            .content { padding: 24px 0; font-size: 15px; line-height: 1.6; color: #334155; }
            .info-table { width: 100%; border-collapse: collapse; margin: 20px 0; background: #f8fafc; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; }
            .info-table td { padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 14px; }
            .info-table tr:last-child td { border-bottom: none; }
            .label { font-weight: 600; color: #475569; width: 40%; }
            .value { color: #0f172a; font-weight: 500; }
            .btn { display: inline-block; background-color: #d97706; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 10px; font-weight: bold; font-size: 14px; margin-top: 12px; }
            .footer { border-top: 1px solid #f1f5f9; padding-top: 16px; text-align: center; font-size: 12px; color: #94a3b8; }
          </style>
        </head>
        <body>
          <div class='container'>
            <div class='header'>
              <h1 class='title'>Chalet CosyNest</h1>
              <p class='subtitle'>Hautes-Alpes • Vars 2000 — Alerte Ouverture 2027</p>
            </div>
            <div class='content'>
              <p>Nouveau prospect inscrit sur <strong>chaletcosynest.fr</strong> !</p>
              <p>Cette personne souhaite être prévenue en avant-première dès l'ouverture des réservations pour début 2027.</p>
              <table class='info-table'>
                <tr>
                  <td class='label'>Adresse e-mail</td>
                  <td class='value'><a href='mailto:{$safeEmail}' style='color:#0f172a;'>{$safeEmail}</a></td>
                </tr>
                <tr>
                  <td class='label'>Date d'inscription</td>
                  <td class='value'>{$safeDate} (heure de Paris)</td>
                </tr>
                <tr>
                  <td class='label'>Langue du site</td>
                  <td class='value'>{$language}</td>
                </tr>
                <tr>
                  <td class='label'>Source</td>
                  <td class='value'>Formulaire d'alerte ouverture début 2027</td>
                </tr>
              </table>
              <p style='text-align: center;'>
                <a href='{$mailtoReply}' class='btn'>Répondre au prospect</a>
              </p>
            </div>
            <div class='footer'>
              <p>Notification automatique envoyée depuis chaletcosynest.fr</p>
            </div>
          </div>
        </body>
        </html>
        ";

        // 1. Save prospect into CRM database (best effort, never blocks email)
        $prospectSaved = false;
        try {
            $prospectId = 'early-' . substr(md5(strtolower($prospectEmail)), 0, 12);
            $emailPrefix = explode('@', $prospectEmail)[0] ?: 'Prospect 2027';
            $notes = "Inscription alerte ouverture réservations début 2027 ({$dateFormatted}, langue: {$language})";

            $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
            if ($driver === 'sqlite') {
                $sql = "INSERT OR REPLACE INTO prospects (id, name, email, phone, source, status_tag, notes, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)";
            } else {
                $sql = "INSERT INTO prospects (id, name, email, phone, source, status_tag, notes, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        ON DUPLICATE KEY UPDATE
                        notes = VALUES(notes), source = VALUES(source)";
            }

            $stmt = $pdo->prepare($sql);
            $stmt->execute([
                $prospectId,
                $emailPrefix,
                $prospectEmail,
                'N/A',
                'Alerte 2027 (Site Web)',
                'Nouveau Prospect',
                $notes,
                $dateSql
            ]);
            $prospectSaved = true;
        } catch (Exception $e) {
            // Do not fail email sending if DB insert fails
        }

        // 2. Send notification email via Infomaniak local SMTP
        $mailResult = send_php_email($recipientOwner, $subject, $htmlBody, $senderEmail, $senderName, $prospectEmail);

        if (!$mailResult['success']) {
            http_response_code(502);
            echo json_encode([
                "status" => "error",
                "emailSent" => false,
                "prospectSaved" => $prospectSaved,
                "error" => $mailResult['error'] ?? "Impossible d'envoyer l'e-mail de notification.",
                "details" => $mailResult
            ]);
            exit();
        }

        echo json_encode([
            "status" => "success",
            "emailSent" => true,
            "prospectSaved" => $prospectSaved,
            "method" => $mailResult['method'] ?? 'smtp',
            "message" => "Inscription enregistrée et notification envoyée à {$recipientOwner}."
        ]);
        exit();
    }

    if ($action === 'send_contract_reminder') {
        $guestEmail = trim((string)($body['email'] ?? ''));
        $guestName = trim((string)($body['guestName'] ?? 'Voyageur'));
        $bookingId = trim((string)($body['bookingId'] ?? ''));
        $checkIn = trim((string)($body['checkIn'] ?? ''));
        $checkOut = trim((string)($body['checkOut'] ?? ''));

        if (empty($guestEmail) || !filter_var($guestEmail, FILTER_VALIDATE_EMAIL) || empty($bookingId)) {
            http_response_code(400);
            echo json_encode(["status" => "error", "sent" => false, "error" => "Adresse e-mail ou référence de réservation invalide."]);
            exit();
        }

        $safeName = htmlspecialchars($guestName, ENT_QUOTES, 'UTF-8');
        $safeBookingId = htmlspecialchars($bookingId, ENT_QUOTES, 'UTF-8');
        $safeCheckIn = htmlspecialchars($checkIn, ENT_QUOTES, 'UTF-8');
        $safeCheckOut = htmlspecialchars($checkOut, ENT_QUOTES, 'UTF-8');
        $signUrl = 'https://chaletcosynest.fr/guest/' . rawurlencode($bookingId);

        $subject = "Chalet CosyNest — Signature de votre contrat de location (Réf. {$bookingId})";
        $htmlBody = "
        <!DOCTYPE html>
        <html lang='fr'>
        <head>
          <meta charset='UTF-8'>
          <style>
            body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #1e293b; margin: 0; padding: 20px; }
            .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; padding: 32px; border: 1px solid #e2e8f0; }
            .header { text-align: center; border-bottom: 1px solid #f1f5f9; padding-bottom: 20px; }
            .title { font-size: 24px; font-weight: bold; color: #0f172a; margin: 0; }
            .subtitle { color: #64748b; font-size: 14px; margin-top: 4px; }
            .content { padding: 24px 0; font-size: 15px; line-height: 1.6; color: #334155; }
            .summary { background-color: #fefce8; border: 1px solid #fde68a; border-radius: 12px; padding: 16px; margin: 20px 0; font-size: 14px; }
            .btn { display: inline-block; background-color: #9B6B43; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 12px; font-weight: bold; font-size: 14px; margin-top: 12px; }
            .footer { border-top: 1px solid #f1f5f9; padding-top: 20px; text-align: center; font-size: 12px; color: #94a3b8; }
          </style>
        </head>
        <body>
          <div class='container'>
            <div class='header'>
              <h1 class='title'>Chalet CosyNest</h1>
              <p class='subtitle'>Hautes-Alpes • Vars 2000</p>
            </div>
            <div class='content'>
              <p>Bonjour <strong>{$safeName}</strong>,</p>
              <p>Afin de finaliser votre séjour au <strong>Chalet CosyNest</strong> et débloquer automatiquement le code d'accès de votre boîte à clés extérieure Igloohome, nous vous invitons à signer électroniquement votre contrat de location.</p>
              <div class='summary'>
                <strong>Référence :</strong> {$safeBookingId}<br>
                <strong>Séjour :</strong> du {$safeCheckIn} au {$safeCheckOut}
              </div>
              <p style='text-align: center;'>
                <a href='{$signUrl}' class='btn'>Signer mon contrat en ligne</a>
              </p>
            </div>
            <div class='footer'>
              <p>Chalet CosyNest — Vars 2000<br>Contact : <a href='mailto:contact@chaletcosynest.fr' style='color:#9B6B43;'>contact@chaletcosynest.fr</a></p>
            </div>
          </div>
        </body>
        </html>
        ";

        $mailResult = send_php_email($guestEmail, $subject, $htmlBody, "contact@chaletcosynest.fr", "Chalet CosyNest");

        echo json_encode([
            "status" => $mailResult['success'] ? "success" : "error",
            "sent" => $mailResult['success'],
            "message" => $mailResult['success']
                ? "Relance de signature envoyée à {$guestEmail}."
                : ($mailResult['error'] ?? "Échec de l'envoi de la relance."),
            "details" => $mailResult
        ]);
        exit();
    }

    if ($action === 'save_prospect') {
        $prospect = $body['prospect'] ?? null;
        if (!$prospect || empty($prospect['id']) || empty($prospect['email'])) {
            http_response_code(400);
            echo json_encode(["error" => "Données prospect invalides"]);
            exit();
        }

        $sql = "INSERT INTO prospects (id, name, email, phone, source, status_tag, notes, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                name = VALUES(name), email = VALUES(email), phone = VALUES(phone),
                source = VALUES(source), status_tag = VALUES(status_tag), notes = VALUES(notes)";
        
        $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        if ($driver === 'sqlite') {
            $sql = "INSERT OR REPLACE INTO prospects (id, name, email, phone, source, status_tag, notes, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)";
        }

        $stmt = $pdo->prepare($sql);
        $stmt->execute([
            $prospect['id'],
            $prospect['name'],
            $prospect['email'],
            $prospect['phone'] ?? 'N/A',
            $prospect['source'] ?? 'Formulaire Web',
            $prospect['statusTag'] ?? 'Nouveau Prospect',
            $prospect['notes'] ?? '',
            $prospect['createdAt'] ?? date('Y-m-d')
        ]);

        echo json_encode(["status" => "success", "message" => "Prospect enregistré en BDD", "id" => $prospect['id']]);
        exit();
    }

    if ($action === 'delete_prospect') {
        $id = $body['id'] ?? null;
        if ($id) {
            $stmt = $pdo->prepare("DELETE FROM prospects WHERE id = ?");
            $stmt->execute([$id]);
        }
        echo json_encode(["status" => "success", "message" => "Prospect supprimé de la BDD"]);
        exit();
    }

    if ($action === 'save_campaign') {
        $campaign = $body['campaign'] ?? null;
        if (!$campaign || empty($campaign['id']) || empty($campaign['title'])) {
            http_response_code(400);
            echo json_encode(["error" => "Données campagne invalides"]);
            exit();
        }

        $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $sql = ($driver === 'sqlite') 
            ? "INSERT OR REPLACE INTO email_campaigns (id, title, subject, target_segment, promo_code, custom_body, status, created_date, recipients_count, open_rate_percent, click_rate_percent, revenue_generated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            : "REPLACE INTO email_campaigns (id, title, subject, target_segment, promo_code, custom_body, status, created_date, recipients_count, open_rate_percent, click_rate_percent, revenue_generated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
        
        $stmt = $pdo->prepare($sql);
        $stmt->execute([
            $campaign['id'],
            $campaign['title'],
            $campaign['subject'] ?? '',
            $campaign['targetSegment'] ?? 'all',
            $campaign['promoCode'] ?? '',
            $campaign['customBody'] ?? '',
            $campaign['status'] ?? 'draft',
            $campaign['createdDate'] ?? date('Y-m-d'),
            (int)($campaign['recipientsCount'] ?? 0),
            (int)($campaign['openRatePercent'] ?? 0),
            (int)($campaign['clickRatePercent'] ?? 0),
            (float)($campaign['revenueGenerated'] ?? 0)
        ]);

        echo json_encode(["status" => "success", "message" => "Campagne enregistrée en BDD", "id" => $campaign['id']]);
        exit();
    }

    if ($action === 'delete_campaign') {
        $id = $body['id'] ?? null;
        if ($id) {
            $stmt = $pdo->prepare("DELETE FROM email_campaigns WHERE id = ?");
            $stmt->execute([$id]);
        }
        echo json_encode(["status" => "success", "message" => "Campagne supprimée de la BDD"]);
        exit();
    }

    if ($action === 'send_test_email') {
        $testEmail = $body['email'] ?? $body['testEmail'] ?? '';
        $subject = $body['subject'] ?? '🧪 Test de Réception E-mail — Chalet CosyNest';
        $promoCode = $body['promoCode'] ?? 'DIRECT15';
        $rawCustomBody = $body['customBody'] ?? $body['content'] ?? null;

        if (empty($testEmail) || !filter_var($testEmail, FILTER_VALIDATE_EMAIL)) {
            http_response_code(400);
            echo json_encode(["status" => "error", "error" => "Adresse e-mail de test invalide."]);
            exit();
        }

        $senderEmail = "contact@chaletcosynest.fr";
        $senderName = "Chalet CosyNest";

        if (!empty($rawCustomBody)) {
            $formatted = htmlspecialchars($rawCustomBody, ENT_QUOTES, 'UTF-8');
            $formatted = str_replace(['{{nom}}', '{{nom_destinataire}}'], 'Sebastien', $formatted);
            $formatted = str_replace('{{code_promo}}', htmlspecialchars($promoCode), $formatted);
            $formatted = preg_replace('/\*\*(.*?)\*\*/s', '<strong>$1</strong>', $formatted);
            $formatted = preg_replace('/\*([^\*]+)\*/s', '<em>$1</em>', $formatted);
            $formatted = nl2br($formatted);
            $bodyHtmlContent = "<div style='font-size:15px; line-height:1.6; color:#334155;'>{$formatted}</div>";
        } else {
            $bodyHtmlContent = "
              <p>Bonjour <strong>Sebastien</strong>,</p>
              <p>Ceci est un e-mail de test du système CRM Chalet CosyNest.</p>
              <p>Réduction privilège de <strong>-15% sur votre séjour en direct</strong> avec le code promo :</p>
            ";
        }

        $htmlBody = "
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset='UTF-8'>
          <style>
            body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #1e293b; margin: 0; padding: 20px; }
            .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; padding: 32px; border: 1px solid #e2e8f0; }
            .header { text-align: center; border-bottom: 1px solid #f1f5f9; padding-bottom: 20px; }
            .title { font-size: 24px; font-weight: bold; color: #0f172a; margin: 0; }
            .subtitle { color: #64748b; font-size: 14px; margin-top: 4px; }
            .content { padding: 24px 0; font-size: 15px; line-height: 1.6; color: #334155; }
            .promo-box { background-color: #f0fdf4; border: 1px solid #bbf7d0; padding: 20px; border-radius: 12px; text-align: center; margin: 24px 0; }
            .promo-code { font-family: monospace; font-size: 24px; font-weight: bold; color: #15803d; letter-spacing: 2px; }
            .btn { display: inline-block; background-color: #4f46e5; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 12px; font-weight: bold; font-size: 14px; margin-top: 16px; }
            .footer { border-top: 1px solid #f1f5f9; padding-top: 20px; text-align: center; font-size: 12px; color: #94a3b8; }
          </style>
        </head>
        <body>
          <div class='container'>
            <div class='header'>
              <h1 class='title'>Chalet CosyNest</h1>
              <p class='subtitle'>Hautes-Alpes • Station de Risoul</p>
            </div>
            <div class='content'>
              {$bodyHtmlContent}
              
              " . (!empty($promoCode) ? "
              <div class='promo-box'>
                <p style='margin:0 0 8px 0; font-size:12px; color:#166534; font-weight:bold; text-transform:uppercase;'>Votre Code Réduction Direct</p>
                <div class='promo-code'>" . htmlspecialchars($promoCode) . "</div>
              </div>" : "") . "

              <p style='text-align: center;'>
                <a href='https://chaletcosynest.fr/dev#booking' class='btn'>Réserver mon séjour au Chalet</a>
              </p>
            </div>
            <div class='footer'>
              <p>Chalet CosyNest — Risoul 1850<br>Contact : <a href='mailto:contact@chaletcosynest.fr' style='color:#4f46e5;'>contact@chaletcosynest.fr</a></p>
            </div>
          </div>
        </body>
        </html>
        ";

        $mailResult = send_php_email($testEmail, $subject, $htmlBody, $senderEmail, $senderName);

        echo json_encode([
            "status" => $mailResult['success'] ? "success" : "error",
            "message" => $mailResult['success'] 
                ? "E-mail de test envoyé avec succès à $testEmail via {$mailResult['method']}." 
                : ($mailResult['error'] ?? "Échec de l'envoi."),
            "testEmail" => $testEmail,
            "sent" => $mailResult['success'],
            "details" => $mailResult
        ]);
        exit();
    }

    if ($action === 'dispatch_campaign') {
        $campaignId = $body['id'] ?? ('camp-' . time());
        $campaignTitle = $body['title'] ?? 'Offre Chalet CosyNest';
        $recipients = $body['recipients'] ?? [];
        $subject = $body['subject'] ?? '🎁 Offre privilège au Chalet CosyNest';
        $promoCode = $body['promoCode'] ?? 'DIRECT15';
        $targetSegment = $body['targetSegment'] ?? 'all';
        $rawCustomBody = $body['customBody'] ?? $body['content'] ?? null;
        $campaignId = 'camp-' . time();

        $senderEmail = "contact@chaletcosynest.fr";
        $senderName = "Chalet CosyNest";

        $sentCount = 0;
        $failedCount = 0;

        foreach ($recipients as $recipient) {
            $toEmail = is_array($recipient) ? ($recipient['email'] ?? '') : $recipient;
            $toName = is_array($recipient) ? ($recipient['name'] ?? 'Voyageur') : 'Voyageur';

            if (empty($toEmail) || !filter_var($toEmail, FILTER_VALIDATE_EMAIL)) {
                continue;
            }

            if (!empty($rawCustomBody)) {
                $formatted = htmlspecialchars($rawCustomBody, ENT_QUOTES, 'UTF-8');
                $formatted = str_replace(['{{nom}}', '{{nom_destinataire}}'], htmlspecialchars($toName), $formatted);
                $formatted = str_replace('{{code_promo}}', htmlspecialchars($promoCode), $formatted);
                $formatted = preg_replace('/\*\*(.*?)\*\*/s', '<strong>$1</strong>', $formatted);
                $formatted = preg_replace('/\*([^\*]+)\*/s', '<em>$1</em>', $formatted);
                $formatted = nl2br($formatted);

                $bodyHtmlContent = "<div style='font-size:15px; line-height:1.6; color:#334155;'>{$formatted}</div>";
            } else {
                $bodyHtmlContent = "
                  <p>Bonjour <strong>" . htmlspecialchars($toName) . "</strong>,</p>
                  <p>Nous espérons que vous préparez votre prochain séjour au Chalet CosyNest !</p>
                  <p>Bénéficiez d'une réduction privilège de <strong>-15% sur votre séjour en direct</strong> sur notre site avec le code promo :</p>
                ";
            }

            $htmlBody = "
            <!DOCTYPE html>
            <html>
            <head>
              <meta charset='UTF-8'>
              <style>
                body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #1e293b; margin: 0; padding: 20px; }
                .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; padding: 32px; border: 1px solid #e2e8f0; }
                .header { text-align: center; border-bottom: 1px solid #f1f5f9; padding-bottom: 20px; }
                .title { font-size: 24px; font-weight: bold; color: #0f172a; margin: 0; }
                .subtitle { color: #64748b; font-size: 14px; margin-top: 4px; }
                .content { padding: 24px 0; font-size: 15px; line-height: 1.6; color: #334155; }
                .promo-box { background-color: #f0fdf4; border: 1px solid #bbf7d0; padding: 20px; border-radius: 12px; text-align: center; margin: 24px 0; }
                .promo-code { font-family: monospace; font-size: 24px; font-weight: bold; color: #15803d; letter-spacing: 2px; }
                .btn { display: inline-block; background-color: #4f46e5; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 12px; font-weight: bold; font-size: 14px; margin-top: 16px; }
                .footer { border-top: 1px solid #f1f5f9; padding-top: 20px; text-align: center; font-size: 12px; color: #94a3b8; }
              </style>
            </head>
            <body>
              <div class='container'>
                <div class='header'>
                  <h1 class='title'>Chalet CosyNest</h1>
                  <p class='subtitle'>Hautes-Alpes • Station de Risoul</p>
                </div>
                <div class='content'>
                  {$bodyHtmlContent}
                  
                  " . (!empty($promoCode) ? "
                  <div class='promo-box'>
                    <p style='margin:0 0 8px 0; font-size:12px; color:#166534; font-weight:bold; text-transform:uppercase;'>Votre Code Réduction Direct</p>
                    <div class='promo-code'>" . htmlspecialchars($promoCode) . "</div>
                  </div>" : "") . "

                  <p style='text-align: center;'>
                    <a href='https://chaletcosynest.fr/dev#booking' class='btn'>Réserver mon séjour au Chalet</a>
                  </p>
                </div>
                <div class='footer'>
                  <p>Chalet CosyNest — Risoul 1850<br>Contact : <a href='mailto:contact@chaletcosynest.fr' style='color:#4f46e5;'>contact@chaletcosynest.fr</a></p>
                </div>
              </div>
            </body>
            </html>
            ";

            $res = send_php_email($toEmail, $subject, $htmlBody, $senderEmail, $senderName);
            if ($res['success']) {
                $sentCount++;
            } else {
                $failedCount++;
            }
        }

        // Save campaign record into BDD
        try {
            $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
            $sqlCamp = ($driver === 'sqlite') ? "INSERT OR REPLACE INTO email_campaigns" : "REPLACE INTO email_campaigns";
            $stmtCamp = $pdo->prepare("$sqlCamp (id, title, subject, target_segment, promo_code, custom_body, status, created_date, recipients_count, open_rate_percent, click_rate_percent, revenue_generated) VALUES (?, ?, ?, ?, ?, ?, 'sent', ?, ?, 100, 50, 0)");
            $stmtCamp->execute([$campaignId, $campaignTitle, $subject, $targetSegment, $promoCode, $rawCustomBody ?? '', date('Y-m-d'), count($recipients)]);
        } catch (Exception $e) {
            // Ignore BDD save error for campaign
        }

        echo json_encode([
            "status" => "success",
            "message" => "Campagne '$campaignTitle' envoyée via contact@chaletcosynest.fr.",
            "recipientsCount" => count($recipients),
            "sentCount" => $sentCount,
            "failedCount" => $failedCount,
            "sender" => $senderEmail,
            "dispatchedAt" => date('Y-m-d H:i:s')
        ]);
        exit();
    }
}

http_response_code(400);
echo json_encode(["error" => "Action invalide"]);
