const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

export function isCapacitorNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (
    window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
    }
  ).Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function') {
    return cap.isNativePlatform();
  }
  return window.location.protocol === 'capacitor:';
}

export function isStaticHostWithoutBackend(): boolean {
  if (RAW_API_BASE.length > 0) return false;
  if (typeof window === 'undefined') return false;
  if (isCapacitorNativeApp()) return true;
  const host = window.location.hostname.toLowerCase();
  return host.endsWith('.github.io');
}

export function hasBackendProxy(): boolean {
  return !isStaticHostWithoutBackend();
}

export function buildApiUrl(apiPath: string): string {
  const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  if (RAW_API_BASE.length > 0) {
    return `${RAW_API_BASE}${normalizedPath}`;
  }
  return normalizedPath;
}
