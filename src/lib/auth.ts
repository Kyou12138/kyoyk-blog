import { createHmac, randomBytes, scrypt as scryptAsync, scryptSync, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 32;
export const MAX_PASSWORD_LENGTH = 256;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

const secret = (): string => {
  const value = process.env.AUTH_SECRET;
  if (!value || value.length < 16) {
    throw new Error("缺少 AUTH_SECRET（至少 16 字符），请在环境变量中配置。");
  }
  return value;
};

/** 存储格式：scrypt:16384:<saltHex>:<hashHex>，由 `npm run auth:hash` 生成。 */
export const hashPassword = (password: string): string => {
  const salt = randomBytes(16);
  const hash = scryptSync(password.normalize("NFKC"), salt, KEY_LENGTH, SCRYPT);
  return `scrypt:${SCRYPT.N}:${salt.toString("hex")}:${hash.toString("hex")}`;
};

const HEX_RE = /^[0-9a-f]+$/i;

export const verifyPassword = async (password: string, stored: string): Promise<boolean> => {
  if (!password || password.length > MAX_PASSWORD_LENGTH) return false;
  const parts = stored.split(":");
  if (parts.length !== 4) return false;
  const [scheme, iterations, saltHex, hashHex] = parts;
  if (
    scheme !== "scrypt" ||
    !saltHex ||
    !hashHex ||
    saltHex.length % 2 !== 0 ||
    hashHex.length % 2 !== 0 ||
    saltHex.length < 16 ||
    hashHex.length < 32 ||
    !HEX_RE.test(saltHex) ||
    !HEX_RE.test(hashHex)
  ) {
    return false;
  }

  const n = Number(iterations) || SCRYPT.N;
  if (!Number.isInteger(n) || n < 1024 || n > 65536 || (n & (n - 1)) !== 0) return false;

  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(hashHex, "hex");
  const normalized = password.normalize("NFKC");

  try {
    const actual = await new Promise<Buffer>((resolve, reject) => {
      scryptAsync(normalized, salt, expected.length, { ...SCRYPT, N: n }, (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey);
      });
    });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
};

const sign = (payload: string): string =>
  createHmac("sha256", secret()).update(payload).digest("base64url");

export const createToken = (ttlMs: number, scope = "admin"): string => {
  const payload = `${scope}.${Date.now() + ttlMs}`;
  return `${payload}.${sign(payload)}`;
};

export const verifyToken = (token: string | undefined, scope = "admin"): boolean => {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [tokenScope, expires, signature] = parts;
  if (tokenScope !== scope) return false;
  if (Number(expires) < Date.now()) return false;

  const expected = Buffer.from(sign(`${tokenScope}.${expires}`));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
};

