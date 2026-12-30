/**
 * Authentication API Service (Hybrid OAuth2 & Demo Login)
 */

import { User, AuthTokenResponse } from '../../types';
import {
  API_BASE_URL,
  ApiError,
  setAuthToken,
  fetchWithTimeout,
  getAuthHeaders,
  getAuthToken,
  isMockEnabled,
} from './client';

const DEMO_USERS: Record<string, User> = {
  'admin@smartdesk.ai': {
    id: 1,
    email: 'admin@smartdesk.ai',
    full_name: 'SmartDesk Administrator',
    role: 'admin',
    is_active: true,
    created_at: '2026-01-01T00:00:00.000Z',
  },
  'an.nguyen@company.vn': {
    id: 2,
    email: 'an.nguyen@company.vn',
    full_name: 'Nguyễn Văn An',
    role: 'user',
    is_active: true,
    created_at: '2026-01-01T00:00:00.000Z',
  },
};

function buildMockAuth(email: string): AuthTokenResponse {
  const normalized = (email || 'admin@smartdesk.ai').toLowerCase();
  const user: User = DEMO_USERS[normalized] || {
    id: 2,
    email: normalized,
    full_name: normalized.split('@')[0],
    role: normalized.includes('admin') ? 'admin' : 'user',
    is_active: true,
    created_at: new Date().toISOString(),
  };
  const token = `demo-static-token:${user.email}`;
  setAuthToken(token);
  return {
    access_token: token,
    token_type: 'bearer',
    user,
  };
}

export async function loginDemo(email: string): Promise<AuthTokenResponse> {
  if (isMockEnabled()) {
    return buildMockAuth(email);
  }
  try {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/auth/oauth2/login`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, provider: 'demo' }),
      },
      4000
    );

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, err.detail || 'Đăng nhập demo thất bại');
    }

    const data: AuthTokenResponse = await res.json();
    if (!data.user) {
      const userEmail = (data as any).email || 'user@smartdesk.ai';
      data.user = {
        id: 1,
        email: userEmail,
        full_name: (data as any).full_name || userEmail.split('@')[0],
        role: ((data as any).role as any) || 'user',
        is_active: true,
      };
    }
    setAuthToken(data.access_token);
    return data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    return buildMockAuth(email);
  }
}

export async function loginWithGoogle(idToken: string): Promise<AuthTokenResponse> {
  const res = await fetchWithTimeout(
    `${API_BASE_URL}/auth/google`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_token: idToken }),
    },
    5000
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(res.status, err.detail || 'Xác thực Google thất bại');
  }

  const data: AuthTokenResponse = await res.json();
  if (!data.user) {
    const userEmail = (data as any).email || 'user@smartdesk.ai';
    data.user = {
      id: 1,
      email: userEmail,
      full_name: (data as any).full_name || userEmail.split('@')[0],
      role: ((data as any).role as any) || 'user',
      is_active: true,
    };
  }
  setAuthToken(data.access_token);
  return data;
}

export async function getCurrentUser(): Promise<User | null> {
  if (isMockEnabled()) {
    const token = getAuthToken();
    const email = token?.startsWith('demo-static-token:')
      ? token.slice('demo-static-token:'.length)
      : 'admin@smartdesk.ai';
    return buildMockAuth(email).user;
  }
  try {
    const token = getAuthToken();
    if (!token) {
      // Auto-initiate default admin session if not logged in
      const defaultAuth = await loginDemo('admin@smartdesk.ai');
      return defaultAuth.user;
    }

    const headers = getAuthHeaders();
    const res = await fetchWithTimeout(`${API_BASE_URL}/auth/me`, { method: 'GET', headers }, 3000);
    if (!res.ok) {
      // Token might be expired, fallback to demo admin
      const defaultAuth = await loginDemo('admin@smartdesk.ai');
      return defaultAuth.user;
    }
    return await res.json();
  } catch {
    // Offline fallback user (default to admin)
    return buildMockAuth('admin@smartdesk.ai').user;
  }
}

export function logout(): void {
  setAuthToken(null);
}
