import crypto from 'node:crypto';

/**
 * Authenticator-app codes (TOTP, RFC 6238): 6 digits, a new one every 30 seconds.
 * Works with Google Authenticator, Microsoft Authenticator, Authy, 1Password, etc.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30;

function base32Encode(buf: Buffer) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(s: string) {
  const clean = s.replace(/[\s=-]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) throw new Error('Invalid secret');
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A new random secret (160 bits), shown to the user as a setup key / QR code. */
export function newTotpSecret() {
  return base32Encode(crypto.randomBytes(20));
}

function codeAt(secret: Buffer, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', secret).update(counter).digest();
  const offset = h[h.length - 1]! & 0xf;
  const n = ((h[offset]! & 0x7f) << 24) | (h[offset + 1]! << 16) | (h[offset + 2]! << 8) | h[offset + 3]!;
  return String(n % 1_000_000).padStart(6, '0');
}

/**
 * Checks a code (allowing 30 seconds of clock difference either way).
 * Returns the time step it matched, or null. Codes at or before lastStep are refused, so a code works once.
 */
export function verifyTotp(secret: string, code: string, lastStep = 0): number | null {
  const c = code.replace(/\D/g, '');
  if (c.length !== 6) return null;
  let key: Buffer;
  try {
    key = base32Decode(secret);
  } catch {
    return null;
  }
  const now = Math.floor(Date.now() / 1000 / STEP);
  for (const step of [now - 1, now, now + 1]) {
    if (step <= lastStep) continue;
    const expected = codeAt(key, step);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(c))) return step;
  }
  return null;
}

/** The link authenticator apps read from the QR code. */
export function totpUri(secret: string, account: string, issuer: string) {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP}`;
}

/** "ABCD EFGH …" for typing the key by hand */
export const groupKey = (secret: string) => secret.replace(/(.{4})/g, '$1 ').trim();
