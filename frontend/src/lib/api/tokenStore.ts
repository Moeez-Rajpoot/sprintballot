// Keeps the login token in the browser (in "local storage").
// Every access is wrapped in try/catch because the browser can block storage (private mode, blocked cookies).
const STORAGE_KEY = 'sprintballot.token';

// The saved token, or null if there is none.
export function getToken(): string | null {
  // On the server (no browser) there is no storage.
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, token);
  } catch {
    // Storage is blocked: ignore.
  }
}

export function clearToken(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage is blocked: ignore.
  }
}
