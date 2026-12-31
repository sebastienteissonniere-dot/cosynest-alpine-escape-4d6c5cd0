<?php
// Webhook PMS (Beds24 Auto Action) -> Chalet CosyNest Infomaniak BDD
// URL : https://chaletcosynest.fr/api/beds24-webhook.php?token=<SECRET>

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/mailer.php';

header("Content-Type: application/json");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// Ensure required schema exists automatically
$driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
$autoPk = ($driver === 'sqlite') ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';

$pdo->exec("CREATE TABLE IF NOT EXISTS `app_settings` (
  `setting_key` VARCHAR(100) PRIMARY KEY,
  `setting_value` LONGTEXT NOT NULL,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP
);");

$extraCols = [
    "ALTER TABLE `reservations` ADD COLUMN `guest_address` VARCHAR(255) NULL;",
    "ALTER TABLE `reservations` ADD COLUMN `guest_postcode` VARCHAR(30) NULL;",
    "ALTER TABLE `reservations` ADD COLUMN `guest_city` VARCHAR(100) NULL;",
    "ALTER TABLE `reservations` ADD COLUMN `guest_country` VARCHAR(100) NULL;",
    "ALTER TABLE `reservations` ADD COLUMN `contract_signature_data` LONGTEXT NULL;",
    "ALTER TABLE `reservations` ADD COLUMN `contract_signer_ip` VARCHAR(64) NULL;"
];
foreach ($extraCols as $sql) {
    try {
        $pdo->exec($sql);
    } catch (Exception $e) {
        // Already exists
    }
}

// Resolve expected secret token
$expectedToken = getenv('BEDS24_WEBHOOK_TOKEN');
if (empty($expectedToken)) {
    $stmtTok = $pdo->prepare("SELECT setting_value FROM app_settings WHERE setting_key = 'pms_webhook_token'");
    $stmtTok->execute();
    $rowTok = $stmtTok->fetch();
    if ($rowTok && !empty($rowTok['setting_value'])) {
        $expectedToken = $rowTok['setting_value'];
    } else {
        $expectedToken = 'cn_' . bin2hex(random_bytes(16));
        $sqlTok = ($driver === 'sqlite')
            ? "INSERT OR REPLACE INTO app_settings (setting_key, setting_value, updated_at) VALUES ('pms_webhook_token', ?, CURRENT_TIMESTAMP)"
            : "REPLACE INTO app_settings (setting_key, setting_value, updated_at) VALUES ('pms_webhook_token', ?, CURRENT_TIMESTAMP)";
        $pdo->prepare($sqlTok)->execute([$expectedToken]);
    }
}

$providedToken = $_GET['token'] ?? $_SERVER['HTTP_X_WEBHOOK_TOKEN'] ?? '';
if (empty($providedToken) || !hash_equals($expectedToken, (string)$providedToken)) {
    http_response_code(401);
    echo json_encode(["status" => "error", "error" => "Token webhook invalide ou manquant."]);
    exit();
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    echo json_encode(["status" => "ok", "message" => "Webhook PMS Chalet CosyNest actif et authentifié."]);
    exit();
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(["status" => "error", "error" => "Méthode POST requise."]);
    exit();
}

$raw = file_get_contents('php://input');
$body = json_decode($raw, true);
if (!is_array($body)) {
    $body = $_POST;
}

if (!is_array($body) || empty($body)) {
    http_response_code(400);
    echo json_encode(["status" => "error", "error" => "Payload JSON vide ou invalide."]);
    exit();
}

// Helper to clean unresolved Beds24 template placeholders like [GUESTADDRESS]
function clean_pms_val($v) {
    $s = trim((string)($v ?? ''));
    if (preg_match('/^\[[A-Z0-9_]+\]$/', $s)) {
        return '';
    }
    return $s;
}

// Support both nested (docs/BEDS24_AUTO_ACTION.md) and flat Beds24 payloads
$bookingId = clean_pms_val($body['bookingId'] ?? $body['bookId'] ?? $body['id'] ?? '');
if (empty($bookingId)) {
    http_response_code(400);
    echo json_encode(["status" => "error", "error" => "bookingId obligatoire."]);
    exit();
}

$guest = is_array($body['guest'] ?? null) ? $body['guest'] : [];
$dates = is_array($body['dates'] ?? null) ? $body['dates'] : [];
$pricing = is_array($body['pricing'] ?? null) ? $body['pricing'] : [];
$occupancy = is_array($body['occupancy'] ?? null) ? $body['occupancy'] : [];

$firstName = clean_pms_val($guest['firstName'] ?? $body['firstName'] ?? $body['guestFirstName'] ?? '');
$lastName = clean_pms_val($guest['lastName'] ?? $body['lastName'] ?? $body['guestName'] ?? '');
$fullName = trim($firstName . ' ' . $lastName);
if (empty($fullName)) {
    $fullName = 'Voyageur #' . $bookingId;
}

$guestEmail = clean_pms_val($guest['email'] ?? $body['email'] ?? $body['guestEmail'] ?? '');
$guestPhone = clean_pms_val($guest['phone'] ?? $body['phone'] ?? $body['mobile'] ?? $body['guestPhone'] ?? '');
$guestAddress = clean_pms_val($guest['address'] ?? $body['address'] ?? $body['guestAddress'] ?? '');
$guestPostcode = clean_pms_val($guest['postcode'] ?? $body['postcode'] ?? $body['guestPostcode'] ?? '');
$guestCity = clean_pms_val($guest['city'] ?? $body['city'] ?? $body['guestCity'] ?? '');
$guestCountry = clean_pms_val($guest['country'] ?? $body['country'] ?? $body['guestCountry'] ?? '');

$checkIn = clean_pms_val($dates['arrival'] ?? $body['arrival'] ?? $body['checkIn'] ?? '') ?: date('Y-m-d');
$checkOut = clean_pms_val($dates['departure'] ?? $body['departure'] ?? $body['checkOut'] ?? '') ?: date('Y-m-d', strtotime('+7 days'));

$numAdult = (int)($occupancy['numAdult'] ?? $body['numAdult'] ?? 0);
$numChild = (int)($occupancy['numChild'] ?? $body['numChild'] ?? 0);
$numberOfGuests = ($numAdult + $numChild) > 0 ? ($numAdult + $numChild) : (int)($body['numberOfGuests'] ?? 2);

$totalAmount = (float)str_replace(',', '.', clean_pms_val($pricing['price'] ?? $body['price'] ?? $body['totalAmount'] ?? '0'));
$depositRaw = clean_pms_val($pricing['deposit'] ?? $body['deposit'] ?? $body['depositAmount'] ?? '');
$depositAmount = (is_numeric($depositRaw) && (float)$depositRaw > 0) ? (float)$depositRaw : 1500.00;
$notes = clean_pms_val($body['notes'] ?? '');

// Detect booking source (Direct vs Airbnb / Booking.com / VRBO)
$rawSource = strtolower(clean_pms_val($body['source'] ?? $body['referer'] ?? $body['channel'] ?? $body['apiSource'] ?? 'direct'));
if (strpos($rawSource, 'airbnb') !== false) {
    $source = 'Airbnb';
} elseif (strpos($rawSource, 'booking') !== false) {
    $source = 'Booking.com';
} elseif (strpos($rawSource, 'vrbo') !== false || strpos($rawSource, 'abritel') !== false || strpos($rawSource, 'homeaway') !== false) {
    $source = 'VRBO';
} else {
    $source = 'Direct';
}

// Map Beds24 numeric or string booking status
$rawStatus = strtolower(clean_pms_val($body['status'] ?? 'confirmed'));
if ($rawStatus === '0' || $rawStatus === 'cancelled' || $rawStatus === 'canceled') {
    $status = 'cancelled';
} elseif ($rawStatus === 'checked_in') {
    $status = 'checked_in';
} elseif ($rawStatus === 'checked_out') {
    $status = 'checked_out';
} else {
    $status = 'confirmed';
}

// Direct bookings require eIDAS rental contract; OTA bookings are covered by OTA T&Cs
$requiresContract = ($source === 'Direct') ? 1 : 0;

// Check if booking already exists so we NEVER wipe an already-signed contract, verified ID, or deposit
$stmtEx = $pdo->prepare("SELECT * FROM reservations WHERE booking_id = ?");
$stmtEx->execute([$bookingId]);
$existing = $stmtEx->fetch();

$contractSigned = $existing ? (int)$existing['contract_signed'] : 0;
$contractSignedAt = $existing ? $existing['contract_signed_at'] : null;
$identityVerified = $existing ? (int)$existing['identity_verified'] : 0;
$depositStatus = $existing ? $existing['deposit_status'] : 'pending';
$igloohomePinCode = ($existing && !empty($existing['igloohome_pin_code']))
    ? $existing['igloohome_pin_code']
    : clean_pms_val($body['igloohomePinCode'] ?? '');

if (empty($igloohomePinCode)) {
    // Deterministic 6-digit OTP placeholder until Igloohome Cloud sync writes real OTP
    $hash = 0;
    for ($i = 0; $i < strlen($bookingId); $i++) {
        $hash += ord($bookingId[$i]) * ($i + 1);
    }
    $igloohomePinCode = str_pad((string)(($hash * 98765) % 1000000), 6, '9', STR_PAD_LEFT);
}

if ($driver === 'sqlite') {
    $sql = "INSERT INTO reservations
        (booking_id, guest_name, guest_email, guest_phone, guest_address, guest_postcode, guest_city, guest_country, check_in, check_out, number_of_guests, total_amount, source, status, requires_contract, contract_signed, contract_signed_at, identity_verified, deposit_status, deposit_amount, igloohome_pin_code, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(booking_id) DO UPDATE SET
        guest_name=excluded.guest_name,
        guest_email=excluded.guest_email,
        guest_phone=excluded.guest_phone,
        guest_address=excluded.guest_address,
        guest_postcode=excluded.guest_postcode,
        guest_city=excluded.guest_city,
        guest_country=excluded.guest_country,
        check_in=excluded.check_in,
        check_out=excluded.check_out,
        number_of_guests=excluded.number_of_guests,
        total_amount=excluded.total_amount,
        source=excluded.source,
        status=excluded.status,
        requires_contract=excluded.requires_contract,
        deposit_amount=excluded.deposit_amount,
        notes=excluded.notes";
} else {
    $sql = "INSERT INTO reservations
        (booking_id, guest_name, guest_email, guest_phone, guest_address, guest_postcode, guest_city, guest_country, check_in, check_out, number_of_guests, total_amount, source, status, requires_contract, contract_signed, contract_signed_at, identity_verified, deposit_status, deposit_amount, igloohome_pin_code, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
        guest_name=VALUES(guest_name),
        guest_email=VALUES(guest_email),
        guest_phone=VALUES(guest_phone),
        guest_address=VALUES(guest_address),
        guest_postcode=VALUES(guest_postcode),
        guest_city=VALUES(guest_city),
        guest_country=VALUES(guest_country),
        check_in=VALUES(check_in),
        check_out=VALUES(check_out),
        number_of_guests=VALUES(number_of_guests),
        total_amount=VALUES(total_amount),
        source=VALUES(source),
        status=VALUES(status),
        requires_contract=VALUES(requires_contract),
        deposit_amount=VALUES(deposit_amount),
        notes=VALUES(notes)";
}

$stmt = $pdo->prepare($sql);
$stmt->execute([
    $bookingId,
    $fullName,
    $guestEmail,
    $guestPhone,
    $guestAddress,
    $guestPostcode,
    $guestCity,
    $guestCountry,
    $checkIn,
    $checkOut,
    $numberOfGuests,
    $totalAmount,
    $source,
    $status,
    $requiresContract,
    $contractSigned,
    $contractSignedAt,
    $identityVerified,
    $depositStatus,
    $depositAmount,
    $igloohomePinCode,
    $notes
]);

$guestPortalUrl = "https://chaletcosynest.fr/guest/" . rawurlencode($bookingId);

// Optional automatic email to guest when ?sendEmail=1 is enabled on a brand-new booking
// Contract signature is ONLY requested for Direct bookings (never OTA)
$emailSent = false;
if (!$existing && !empty($_GET['sendEmail']) && !empty($guestEmail) && filter_var($guestEmail, FILTER_VALIDATE_EMAIL)) {
    $safeName = htmlspecialchars($fullName, ENT_QUOTES, 'UTF-8');
    $safeIn = htmlspecialchars($checkIn, ENT_QUOTES, 'UTF-8');
    $safeOut = htmlspecialchars($checkOut, ENT_QUOTES, 'UTF-8');
    $isDirectBooking = ($source === 'Direct');
    $emailSubject = $isDirectBooking
        ? "Chalet CosyNest — Votre contrat de location et accès séjour (Réf. {$bookingId})"
        : "Chalet CosyNest — Vos accès et instructions de séjour (Réf. {$bookingId})";
    $emailIntro = $isDirectBooking
        ? "Accédez à votre espace voyageur pour signer électroniquement votre contrat de location, valider votre identité, enregistrer votre caution Swikly et récupérer le code de la boîte à clés extérieure Igloohome :"
        : "Accédez à votre espace voyageur pour valider votre identité et récupérer le code de la boîte à clés extérieure Igloohome :";
    $ctaLabel = $isDirectBooking
        ? "Signer mon contrat & accéder au Portail"
        : "Accéder à mon Portail Voyageur";

    $htmlGuest = "
    <!DOCTYPE html>
    <html lang='fr'><head><meta charset='UTF-8'></head>
    <body style='font-family:Georgia,serif;background:#FAF7F2;color:#3c2415;padding:20px;'>
      <div style='max-width:600px;margin:0 auto;background:#fff;padding:30px;border-radius:16px;border:1px solid #e8dfd3;'>
        <h1 style='color:#9B6B43;text-align:center;margin:0 0 8px;'>Chalet CosyNest</h1>
        <p style='text-align:center;font-size:12px;color:#785233;text-transform:uppercase;letter-spacing:1.5px;margin:0 0 24px;'>Vars 2000 • Espace Voyageur</p>
        <p>Bonjour <strong>{$safeName}</strong>,</p>
        <p>Votre réservation du <strong>{$safeIn}</strong> au <strong>{$safeOut}</strong> est confirmée.</p>
        <p>{$emailIntro}</p>
        <p style='text-align:center;margin:24px 0;'>
          <a href='{$guestPortalUrl}' style='display:inline-block;background:#9B6B43;color:#fff;padding:14px 28px;border-radius:12px;text-decoration:none;font-weight:bold;font-family:Helvetica,Arial,sans-serif;'>{$ctaLabel}</a>
        </p>
      </div>
    </body></html>";
    $mailRes = send_php_email($guestEmail, $emailSubject, $htmlGuest);
    $emailSent = !empty($mailRes['success']);
}

echo json_encode([
    "status" => "success",
    "action" => $existing ? "updated" : "created",
    "bookingId" => $bookingId,
    "source" => $source,
    "requiresContract" => (bool)$requiresContract,
    "contractSigned" => (bool)$contractSigned,
    "guestPortalUrl" => $guestPortalUrl,
    "emailSent" => $emailSent
]);
