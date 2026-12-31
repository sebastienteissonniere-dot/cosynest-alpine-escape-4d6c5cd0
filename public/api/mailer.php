<?php
// Shared Infomaniak local SMTP mailer for Chalet CosyNest APIs

if (!function_exists('read_smtp_response')) {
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
}

if (!function_exists('sanitize_header_value')) {
    function sanitize_header_value($value) {
        return trim(str_replace(["\r", "\n"], '', (string)$value));
    }
}

if (!function_exists('send_php_email')) {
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
}
