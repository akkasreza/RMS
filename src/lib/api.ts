// Session Bearer token held strictly in memory (never localStorage or sessionStorage)
let memoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

/**
 * Resolves the RMS Backend API base URL:
 * - On Vercel (or any separate frontend host): set VITE_API_BASE_URL=https://your-backend.com/api
 * - On same-origin full-stack hosting & local dev: defaults cleanly to /api
 */
export function getApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim();
  // Only accept real HTTP(S) URLs or absolute paths; ignore empty strings or runtime placeholders like "#"
  if (
    !configured ||
    configured === '#' ||
    configured.startsWith('#') ||
    (!/^https?:\/\//i.test(configured) && !configured.startsWith('/'))
  ) {
    return '/api';
  }
  const clean = configured.replace(/\/+$/, '');
  return clean.endsWith('/api') ? clean : `${clean}/api`;
}

export function buildApiUrl(endpoint: string): string {
  const base = getApiBaseUrl();
  const normalizedPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${base}${normalizedPath}`;
}

export async function apiFetch<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-RMS-Client', 'web');
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const isFormData = options.body instanceof FormData;
  if (!isFormData && !headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(buildApiUrl(endpoint), {
    ...options,
    headers,
  });

  if (res.status === 401) {
    const body = await res.json().catch(() => ({ error: 'Session expired.' }));
    throw new Error(body.error || 'Authentication required.');
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data as T;
  }

  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(
        'API endpoint not found (404). If deployed on Vercel, ensure VITE_API_BASE_URL points to your live RMS Backend API.'
      );
    }
    throw new Error(`Request failed (${res.status})`);
  }
  return (await res.text()) as unknown as T;
}

export async function downloadProtectedFile(endpoint: string, fallbackName: string) {
  const headers = new Headers();
  headers.set('X-RMS-Client', 'web');
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const res = await fetch(buildApiUrl(endpoint), { headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Download failed' }));
    throw new Error(err.error || 'Download failed');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
