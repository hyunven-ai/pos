import crypto from 'crypto';
import { cookies } from 'next/headers';
import type { Role, AuthUser } from './types';

export const SESSION_COOKIE_NAME = 'kasir_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

export interface SessionPayload extends AuthUser {
  iat: number;
  exp: number;
}

function getSessionSecret(): string {
  const explicit = process.env.SESSION_SECRET || process.env.AUTH_SECRET;
  if (explicit && explicit.length >= 16) {
    return explicit;
  }
  const seed = process.env.DATABASE_URL || 'kasir-pos-local-dev-secret-change-in-prod';
  return crypto.createHash('sha256').update(`session-key:${seed}`).digest('hex');
}

// ============================================
// PASSWORD HASHING (scrypt + timingSafeEqual)
// ============================================

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(
  password: string,
  storedHash: string | null | undefined
): { valid: boolean; needsRehash: boolean } {
  if (!storedHash || !password) {
    return { valid: false, needsRehash: false };
  }

  if (storedHash.startsWith('scrypt:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 3) {
      return { valid: false, needsRehash: false };
    }
    const [, salt, hashHex] = parts;
    try {
      const expectedBuf = Buffer.from(hashHex, 'hex');
      const actualBuf = crypto.scryptSync(password, salt, 64);
      if (expectedBuf.length !== actualBuf.length) {
        return { valid: false, needsRehash: false };
      }
      return {
        valid: crypto.timingSafeEqual(expectedBuf, actualBuf),
        needsRehash: false,
      };
    } catch {
      return { valid: false, needsRehash: false };
    }
  }

  // Legacy plaintext comparison for unmigrated rows; triggers automatic rehash on login
  const a = Buffer.from(password, 'utf8');
  const b = Buffer.from(storedHash, 'utf8');
  if (a.length !== b.length) {
    return { valid: false, needsRehash: false };
  }
  const valid = crypto.timingSafeEqual(a, b);
  return { valid, needsRehash: valid };
}

// ============================================
// SIGNED STATELESS SESSION COOKIE (HMAC-SHA256)
// ============================================

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function createSessionToken(user: AuthUser): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    id: user.id,
    username: user.username,
    nama_lengkap: user.nama_lengkap,
    role: user.role,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encodedPayload)
      .digest('base64url');

    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as SessionPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed || typeof parsed.id !== 'number' || !parsed.username || !parsed.role || parsed.exp <= now) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getSessionFromCookies(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function setSessionCookie(user: AuthUser): Promise<void> {
  const token = createSessionToken(user);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

// ============================================
// LOGIN BRUTE-FORCE RATE LIMITER
// ============================================

interface RateLimitEntry {
  timestamps: number[];
}

const RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS_PER_ACCOUNT = 8;
const MAX_ATTEMPTS_PER_IP = 25;
const loginFailures = new Map<string, RateLimitEntry>();

function pruneOld(entry: RateLimitEntry, now: number): number[] {
  entry.timestamps = entry.timestamps.filter(ts => now - ts < RATE_WINDOW_MS);
  return entry.timestamps;
}

export function getClientIp(request: Request): string {
  const fwd = request.headers.get('x-forwarded-for');
  if (fwd) {
    return fwd.split(',')[0].trim();
  }
  return request.headers.get('x-real-ip') || 'unknown';
}

export function checkLoginRateLimit(ip: string, username: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const ipKey = `ip:${ip}`;
  const acctKey = `acct:${ip}:${username.toLowerCase()}`;

  const ipEntry = loginFailures.get(ipKey);
  if (ipEntry) {
    const recent = pruneOld(ipEntry, now);
    if (recent.length >= MAX_ATTEMPTS_PER_IP) {
      const retryAfterSec = Math.ceil((RATE_WINDOW_MS - (now - recent[0])) / 1000);
      return { allowed: false, retryAfterSec: Math.max(1, retryAfterSec) };
    }
  }

  const acctEntry = loginFailures.get(acctKey);
  if (acctEntry) {
    const recent = pruneOld(acctEntry, now);
    if (recent.length >= MAX_ATTEMPTS_PER_ACCOUNT) {
      const retryAfterSec = Math.ceil((RATE_WINDOW_MS - (now - recent[0])) / 1000);
      return { allowed: false, retryAfterSec: Math.max(1, retryAfterSec) };
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

export function recordLoginFailure(ip: string, username: string): void {
  const now = Date.now();
  for (const key of [`ip:${ip}`, `acct:${ip}:${username.toLowerCase()}`]) {
    const entry = loginFailures.get(key) || { timestamps: [] };
    pruneOld(entry, now);
    entry.timestamps.push(now);
    loginFailures.set(key, entry);
  }
  // Prevent unbounded map growth
  if (loginFailures.size > 5000) {
    for (const [k, v] of loginFailures.entries()) {
      if (pruneOld(v, now).length === 0) {
        loginFailures.delete(k);
      }
    }
  }
}

export function clearLoginFailures(ip: string, username: string): void {
  loginFailures.delete(`acct:${ip}:${username.toLowerCase()}`);
}

// ============================================
// SERVER-SIDE RBAC FOR /api/neon ACTIONS
// ============================================

const GET_PERMISSIONS: Record<string, Role[]> = {
  ping: ['super_admin'],
  getKategoris: ['super_admin', 'admin_gudang', 'kasir'],
  getBarangs: ['super_admin', 'admin_gudang', 'kasir'],
  getMerks: ['super_admin', 'admin_gudang', 'kasir'],
  getSuppliers: ['super_admin', 'admin_gudang', 'kasir'],
  getOperators: ['super_admin', 'admin_gudang', 'kasir'],
  searchProducts: ['super_admin', 'admin_gudang', 'kasir'],
  searchBarcode: ['super_admin', 'admin_gudang', 'kasir'],
  getPenjualan: ['super_admin', 'kasir'],
  getDashboardStats: ['super_admin'],
  getDashboardBundle: ['super_admin'],
  getBestSellingProducts: ['super_admin', 'kasir'],
  getUsers: ['super_admin'],
  getLogs: ['super_admin'],
  getItemEntryLogs: ['super_admin', 'admin_gudang'],
  getGaransi: ['super_admin', 'kasir'],
};

const POST_PERMISSIONS: Record<string, Role[]> = {
  createKategori: ['super_admin', 'admin_gudang'],
  createKategorisBulk: ['super_admin', 'admin_gudang'],
  updateKategori: ['super_admin', 'admin_gudang'],
  deleteKategori: ['super_admin', 'admin_gudang'],
  deleteKategorisBulk: ['super_admin', 'admin_gudang'],
  createBarang: ['super_admin', 'admin_gudang'],
  createBarangsBulk: ['super_admin', 'admin_gudang'],
  updateBarang: ['super_admin', 'admin_gudang'],
  deleteBarang: ['super_admin', 'admin_gudang'],
  deleteBarangsBulk: ['super_admin', 'admin_gudang'],
  syncPenjualan: ['super_admin', 'kasir'],
  deletePenjualan: ['super_admin', 'kasir'],
  cancelBarangTerjual: ['super_admin', 'kasir'],
  deleteBarangTerjual: ['super_admin', 'kasir'],
  bulkCancelBarangTerjual: ['super_admin', 'kasir'],
  bulkDeleteBarangTerjual: ['super_admin', 'kasir'],
  updatePenjualanHeader: ['super_admin', 'kasir'],
  createMerk: ['super_admin', 'admin_gudang'],
  updateMerk: ['super_admin', 'admin_gudang'],
  deleteMerk: ['super_admin', 'admin_gudang'],
  deleteMerksBulk: ['super_admin', 'admin_gudang'],
  createSupplier: ['super_admin', 'admin_gudang'],
  updateSupplier: ['super_admin', 'admin_gudang'],
  deleteSupplier: ['super_admin', 'admin_gudang'],
  deleteSuppliersBulk: ['super_admin', 'admin_gudang'],
  createOperator: ['super_admin', 'admin_gudang'],
  deleteOperator: ['super_admin', 'admin_gudang'],
  deleteOperatorsBulk: ['super_admin', 'admin_gudang'],
  createUser: ['super_admin'],
  updateUser: ['super_admin'],
  deleteUser: ['super_admin'],
  writeLog: ['super_admin', 'admin_gudang', 'kasir'],
  createGaransi: ['super_admin', 'kasir'],
  updateGaransi: ['super_admin', 'kasir'],
  deleteGaransi: ['super_admin', 'kasir'],
};

export function isActionAuthorized(role: Role, method: 'GET' | 'POST', action: string): boolean {
  const table = method === 'GET' ? GET_PERMISSIONS : POST_PERMISSIONS;
  const allowed = table[action];
  if (!allowed) return false;
  return allowed.includes(role);
}
