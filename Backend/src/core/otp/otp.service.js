import crypto from 'crypto';
import ms from 'ms';
import { FoodOtp } from './otp.model.js';
import { config } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { ValidationError } from '../auth/errors.js';

const generateOtpCode = () => {
    const code = crypto.randomInt(1000, 10000);
    return String(code);
};

/**
 * Sends SMS via SMS India Hub API
 * @param {string} phone - 10-digit mobile number (will be prefixed with 91)
 * @param {string} otp
 */
/**
 * Build the 12-digit Indian MSISDN (91XXXXXXXXXX).
 * NOTE: a 10-digit mobile can itself start with "91" (e.g. 9123456789), so the
 * country code must be decided by length, not by a "91" prefix check.
 */
const toIndianMsisdn = (phone) => {
    let digits = String(phone || '').replace(/\D/g, '');
    if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
    if (digits.length === 10) return `91${digits}`;
    if (digits.length === 12 && digits.startsWith('91')) return digits;
    return digits.slice(-10).length === 10 ? `91${digits.slice(-10)}` : digits;
};

/** Returns true when SMS India Hub accepted the message. Never throws. */
const sendSmsViaIndiaHub = async (phone, otp) => {
    const maskedPhone = `******${String(phone || '').slice(-4)}`;
    try {
        if (!config.smsApiKey || !config.smsSenderId) {
            logger.error('[SMS] SMS India Hub is not configured (SMS_INDIA_HUB_API_KEY / SMS_INDIA_HUB_SENDER_ID missing)');
            return false;
        }
        const msisdn = toIndianMsisdn(phone);

        // EXACT approved DLT template (sender BGADPL) — text must match character-for-character:
        // "Welcome to ##var##, powered by ##var##. Your OTP for registration ##var##. This OTP is valid for 10 minutes. Please do not share it with anyone.BGADPL"
        // (DLT Template Id 1077104580057767222, template name "App Login")
        const message = `Welcome to Visit Restaurant, powered by Appzeto. Your OTP for registration ${otp}. This OTP is valid for 10 minutes. Please do not share it with anyone.BGADPL`;

        // SMS India Hub HTTP GET API — query param names are case-sensitive per SOP
        // SMS_INDIA_HUB_URL can point to a Cloudflare Worker relay when the server is blocked
        const baseUrl = String(process.env.SMS_INDIA_HUB_URL || '').trim() || 'https://cloud.smsindiahub.in';
        const url = new URL('/vendorsms/pushsms.aspx', baseUrl);
        url.searchParams.append('APIKey', config.smsApiKey);
        url.searchParams.append('sid', config.smsSenderId);
        url.searchParams.append('msisdn', msisdn);
        url.searchParams.append('msg', message);
        url.searchParams.append('gwid', '2');
        url.searchParams.append('fl', '0');
        if (config.smsIndiaHubUsername) {
            url.searchParams.append('uname', config.smsIndiaHubUsername);
        }
        if (config.smsDltTemplateId) {
            url.searchParams.append('DLT_TE_ID', config.smsDltTemplateId);
        }

        // No automatic retry: after a timeout the customer could receive two messages.
        const response = await fetch(url.toString(), { signal: AbortSignal.timeout(20000) });
        const resultText = await response.text();

        // SMS India Hub often returns HTTP 200 even when it refuses the SMS: only ErrorCode 000 is success
        let parsed = null;
        try { parsed = JSON.parse(resultText); } catch { /* plain text (e.g. "Failed#...") means an error */ }

        if (!response.ok || parsed?.ErrorCode !== '000') {
            const hint = parsed?.ErrorCode === '006' ? ' (message does not match the DLT template)' : '';
            logger.error(`[SMS] Not accepted for ${maskedPhone}: HTTP ${response.status}, code ${parsed?.ErrorCode || 'none'}${hint}`);
            return false;
        }
        logger.info(`[SMS] Accepted for ${maskedPhone}`);
        return true;
    } catch (error) {
        // Log the error name only: the message can include the request address (API key + OTP)
        logger.error(`[SMS] Request failed for ${maskedPhone}: ${error?.name || 'Error'}`);
        return false;
    }
};

/**
 * Test login number: user AND delivery partner login always accept this fixed OTP,
 * and no SMS is sent for it. Applies only to this exact number.
 */
const TEST_LOGIN_PHONE = '8766556836';
const TEST_LOGIN_OTP = '1234';

/** Returns the fixed OTP for the whitelisted test number, otherwise null. */
export const getTestLoginOtp = (phone) =>
    String(phone || '').replace(/\D/g, '').slice(-10) === TEST_LOGIN_PHONE ? TEST_LOGIN_OTP : null;

/**
 * @param {string} phone
 * @param {{ staticOtp?: string }} [options] staticOtp: use this fixed OTP and skip SMS + rate limit
 *   (only for explicitly whitelisted test numbers, decided by the caller).
 */
export const createOrUpdateOtp = async (phone, options = {}) => {
    const staticOtp = options.staticOtp ? String(options.staticOtp) : null;
    const existing = await FoodOtp.findOne({ phone });
    const now = new Date();

    // Rate Limiting Logic
    if (existing) {
        const windowMs = (config.otpRateWindow || 600) * 1000;
        const isInWindow = now - existing.lastRequestAt < windowMs;

        if (isInWindow && !config.useDefaultOtp && !staticOtp) {
            if (existing.requestCount >= (config.otpRateLimit || 3)) {
                logger.warn(`Rate limit exceeded for phone ${phone}`);
                throw new ValidationError(`Too many OTP requests. Please try again after ${Math.ceil(windowMs / 60000)} minutes.`);
            }
            existing.requestCount += 1;
        } else {
            // Reset count if window has passed
            existing.requestCount = 1;
        }
    }

    let otp;
    if (staticOtp) {
        otp = staticOtp;
        logger.info(`Static test OTP used for whitelisted phone ${phone} (no SMS sent)`);
    } else if (config.useDefaultOtp) {
        otp = '1234';
        logger.info(`Default OTP mode enabled – OTP is ${otp} for phone ${phone}`);
    } else {
        otp = generateOtpCode();
    }

    // Expiry calculation: prioritize seconds, then minutes, then fallback to MS string
    let ttlMs;
    if (config.otpExpirySeconds) {
        ttlMs = config.otpExpirySeconds * 1000;
    } else if (config.otpExpiryMinutes) {
        ttlMs = config.otpExpiryMinutes * 60 * 1000;
    } else {
        ttlMs = ms(config.otpExpiry || '5m');
    }
    const expiresAt = new Date(now.getTime() + ttlMs);

    if (existing) {
        existing.otp = otp;
        existing.expiresAt = expiresAt;
        existing.attempts = 0;
        existing.lastRequestAt = now;
        await existing.save();
    } else {
        await FoodOtp.create({ 
            phone, 
            otp, 
            expiresAt,
            requestCount: 1,
            lastRequestAt: now
        });
    }

    // Only send SMS if not in default OTP mode / not a whitelisted test number
    if (!config.useDefaultOtp && !staticOtp) {
        const sent = await sendSmsViaIndiaHub(phone, otp);
        if (!sent) {
            // Tell the client instead of pretending the OTP was sent (it would never arrive).
            throw new ValidationError('Could not send OTP SMS right now. Please try again in a minute.');
        }
    }

    return otp;
};

export const verifyOtp = async (phone, otp) => {
    // If default OTP mode is active, accept 1234 or 123456 immediately
    if (config.useDefaultOtp && (String(otp).trim() === '1234' || String(otp).trim() === '123456')) {
        const record = await FoodOtp.findOne({ phone });
        if (record) {
            await record.deleteOne();
        }
        return { valid: true };
    }

    const record = await FoodOtp.findOne({ phone });
    if (!record) {
        return { valid: false, reason: 'OTP not found' };
    }

    if (record.expiresAt < new Date()) {
        return { valid: false, reason: 'OTP expired' };
    }

    if (record.attempts >= config.otpMaxAttempts) {
        return { valid: false, reason: 'Max attempts exceeded' };
    }

    record.attempts += 1;

    if (record.otp !== otp) {
        await record.save();
        return { valid: false, reason: 'Invalid OTP' };
    }

    await record.deleteOne();
    return { valid: true };
};

