import { Role, AuthUser } from './types';

const STORAGE_KEY = 'series_ponsel_auth';

export interface LoginResult {
  user: AuthUser | null;
  error?: string;
}

export async function loginWithDetail(username: string, password: string): Promise<LoginResult> {
  if (typeof window === 'undefined') {
    return { user: null, error: 'Login hanya tersedia di browser' };
  }

  const uname = (username || '').trim();
  const pass = (password || '').trim();

  if (!uname || !pass) {
    return { user: null, error: 'Username dan password wajib diisi.' };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch('/api/neon', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        action: 'login',
        payload: { username: uname, password: pass },
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok || !json?.data) {
      return {
        user: null,
        error: json?.error || 'Username atau password salah. Coba lagi.',
      };
    }

    const user: AuthUser = {
      id: Number(json.data.id),
      username: json.data.username,
      nama_lengkap: json.data.nama_lengkap,
      role: json.data.role as Role,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    return { user };
  } catch {
    return {
      user: null,
      error: 'Tidak dapat terhubung ke server autentikasi. Periksa koneksi internet Anda.',
    };
  }
}

export async function login(username: string, password: string): Promise<AuthUser | null> {
  const result = await loginWithDetail(username, password);
  return result.user;
}

export async function verifyServerSession(): Promise<AuthUser | null> {
  if (typeof window === 'undefined') return null;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch('/api/neon?action=me', {
      method: 'GET',
      credentials: 'same-origin',
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (res.status === 401 || res.status === 403) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }

    if (!res.ok) {
      return getCurrentUser();
    }

    const json = await res.json();
    if (json?.ok && json?.data) {
      const verified: AuthUser = {
        id: Number(json.data.id),
        username: json.data.username,
        nama_lengkap: json.data.nama_lengkap,
        role: json.data.role as Role,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(verified));
      return verified;
    }
    return null;
  } catch {
    // Offline: keep cached display user if present, API requests will still enforce server session when online
    return getCurrentUser();
  }
}

export async function logout(): Promise<void> {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(STORAGE_KEY);
    try {
      await fetch('/api/neon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ action: 'logout', payload: {} }),
      });
    } catch {
      // Ignore network errors during logout
    }
  }
}

export function getCurrentUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return null;
    return JSON.parse(stored) as AuthUser;
  } catch {
    return null;
  }
}

// RBAC - Permission check (untuk tampilan menu; otorisasi sebenarnya diverifikasi di server)
export const PERMISSIONS: Record<Role, string[]> = {
  super_admin: [
    'dashboard', 'master', 'stock', 'transaksi', 'pengaturan', 'laporan', 'barcode'
  ],
  admin_gudang: [
    'master', 'stock', 'barcode'
  ],
  kasir: [
    'transaksi', 'pengaturan', 'barcode'
  ],
};

export function canAccess(role: Role, feature: string): boolean {
  return PERMISSIONS[role]?.includes(feature) ?? false;
}

export function getRoleLabel(role: Role): string {
  const labels: Record<Role, string> = {
    super_admin: 'Super Admin',
    admin_gudang: 'Admin Gudang',
    kasir: 'Kasir',
  };
  return labels[role] ?? role;
}

export function getRoleBadgeClass(role: Role): string {
  const classes: Record<Role, string> = {
    super_admin: 'badge-error',
    admin_gudang: 'badge-info',
    kasir: 'badge-success',
  };
  return classes[role] ?? 'badge-gray';
}
