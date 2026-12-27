package com.tomato.payment;

import com.tomato.common.ApiException;
import com.tomato.infrastructure.TomatoProperties;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/** Verifies "X-Signature: t=unix,v1=hex" where hex = HMAC-SHA256(secret, "t.rawBody"). */
@Component
public class WebhookSignatureVerifier {
    private static final Pattern HEADER = Pattern.compile("t=(\\d{1,12}),\\s*v1=([0-9a-fA-F]{64})");

    private final byte[] secret;
    private final long toleranceSeconds;

    WebhookSignatureVerifier(TomatoProperties props) {
        String configured = props.payment().webhookSecret();
        if (configured == null || configured.isBlank()) {
            throw new IllegalStateException("PAYMENT_WEBHOOK_SECRET must be set");
        }
        this.secret = configured.getBytes(StandardCharsets.UTF_8);
        this.toleranceSeconds = props.payment().tolerance().toSeconds();
    }

    public void verify(String header, byte[] rawBody) {
        Matcher m = header == null ? null : HEADER.matcher(header.trim());
        if (m == null || !m.matches()) {
            throw rejected("Missing or malformed X-Signature header");
        }
        byte[] expected = sign(m.group(1), rawBody);
        if (!MessageDigest.isEqual(expected, HexFormat.of().parseHex(m.group(2)))) { // constant time
            throw rejected("Signature does not match");
        }
        if (Math.abs(Instant.now().getEpochSecond() - Long.parseLong(m.group(1))) > toleranceSeconds) {
            throw rejected("Signature timestamp is outside the allowed window");
        }
    }

    private byte[] sign(String timestamp, byte[] rawBody) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            mac.update((timestamp + ".").getBytes(StandardCharsets.UTF_8));
            return mac.doFinal(rawBody);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static ApiException rejected(String message) {
        return new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_SIGNATURE", message);
    }
}
