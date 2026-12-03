// Spotify login using the Authorization Code flow with PKCE.
//
// PKCE ("pixie") lets a browser app log in without a client secret. Before
// redirecting to Spotify we make a random "verifier", send Spotify only its
// SHA-256 hash (the "challenge"), and later prove we started the login by
// sending the original verifier. Someone who steals the one-time code from the
// URL can't use it, because they don't have the verifier.

const CLIENT_ID = (import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined)?.trim() ?? '';
const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';

// Must match a Redirect URI registered in the Spotify dashboard exactly.
export const REDIRECT_URI = window.location.origin + import.meta.env.BASE_URL;

// Least privilege: only the permissions this app actually uses, and why.
export const SCOPES: { scope: string; why: string }[] = [
  { scope: 'user-read-playback-state', why: 'See what is playing, on which device, and what is queued.' },
  { scope: 'user-read-currently-playing', why: 'Show the current track and album art.' },
  { scope: 'user-modify-playback-state', why: 'Play, pause, seek, skip, change volume and add to the queue.' },
  { scope: 'streaming', why: 'Play music directly in this browser tab.' },
  { scope: 'user-read-email', why: "Required by Spotify's in-browser player. The app never displays or stores it." },
  { scope: 'user-read-private', why: "Required by Spotify's in-browser player. The app never displays or stores it." },
  { scope: 'playlist-read-private', why: 'List your playlists, including private ones.' },
  { scope: 'playlist-modify-private', why: 'Create private playlists and add or remove songs in them.' },
  { scope: 'playlist-modify-public', why: 'Add or remove songs in your public playlists.' },
];

/** True if the current session is missing a permission this version needs. */
export function missingScopes(): boolean {
  const granted = new Set(grantedScopes);
  return granted.size > 0 && SCOPES.some((s) => !granted.has(s.scope));
}

const VERIFIER_KEY = 'pkce_verifier';
const STATE_KEY = 'oauth_state';
const REFRESH_KEY = 'refresh_token';

// The access token lives only in memory (a JS variable), never in storage.
// The refresh token is kept in sessionStorage so a page reload doesn't log you
// out; sessionStorage is wiped when the tab closes.
let accessToken: string | null = null;
let expiresAt = 0;
let grantedScopes: string[] = [];
let refreshInFlight: Promise<string | null> | null = null;

export const isConfigured = () => CLIENT_ID.length > 0;
export const getGrantedScopes = () => grantedScopes;

function base64url(bytes: Uint8Array): string {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(byteLength: number): string {
  // crypto.getRandomValues is a cryptographically secure random source.
  return base64url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return base64url(new Uint8Array(digest));
}

export async function login(): Promise<void> {
  if (!isConfigured()) throw new Error('Missing VITE_SPOTIFY_CLIENT_ID. See README.');
  const verifier = randomString(64);
  // "state" ties the response to this browser tab, which blocks CSRF-style
  // attacks where someone tricks you into finishing *their* login.
  const state = randomString(16);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);

  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    scope: SCOPES.map((s) => s.scope).join(' '),
    code_challenge_method: 'S256',
    code_challenge: await sha256(verifier),
    state,
  });
  window.location.assign(`${AUTHORIZE_URL}?${params}`);
}

type TokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
};

function storeTokens(t: TokenResponse) {
  accessToken = t.access_token;
  // Refresh a minute early so a request never goes out with a dying token.
  expiresAt = Date.now() + (t.expires_in - 60) * 1000;
  if (t.scope) grantedScopes = t.scope.split(' ').filter(Boolean);
  // Spotify may rotate the refresh token; keep the newest one.
  if (t.refresh_token) sessionStorage.setItem(REFRESH_KEY, t.refresh_token);
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error_description || err.error || `Token request failed (${res.status})`);
  }
  return res.json();
}

/** If Spotify just sent us back with ?code=..., finish logging in. */
export async function handleRedirect(): Promise<void> {
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');
  const state = url.searchParams.get('state');
  if (!code && !error) return;

  // Remove the code from the address bar and history right away.
  window.history.replaceState({}, '', REDIRECT_URI);

  const expectedState = sessionStorage.getItem(STATE_KEY);
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);

  if (error) throw new Error(error === 'access_denied' ? 'Login was cancelled.' : error);
  if (!state || state !== expectedState || !verifier) {
    throw new Error('Login response did not match this session. Please try again.');
  }

  storeTokens(
    await tokenRequest({
      grant_type: 'authorization_code',
      code: code!,
      redirect_uri: REDIRECT_URI,
      client_id: CLIENT_ID,
      code_verifier: verifier,
    }),
  );
}

async function refresh(): Promise<string | null> {
  const refreshToken = sessionStorage.getItem(REFRESH_KEY);
  if (!refreshToken) return null;
  try {
    storeTokens(
      await tokenRequest({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: CLIENT_ID,
      }),
    );
    return accessToken;
  } catch {
    logout(); // refresh token revoked or expired
    return null;
  }
}

/** A valid access token, refreshing it if needed. Null means logged out. */
export async function getAccessToken(force = false): Promise<string | null> {
  if (!force && accessToken && Date.now() < expiresAt) return accessToken;
  // If several requests need a refresh at once, share one refresh call.
  refreshInFlight ??= refresh().finally(() => (refreshInFlight = null));
  return refreshInFlight;
}

export function hasSession(): boolean {
  return accessToken !== null || sessionStorage.getItem(REFRESH_KEY) !== null;
}

export function logout(): void {
  accessToken = null;
  expiresAt = 0;
  grantedScopes = [];
  sessionStorage.removeItem(REFRESH_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
}
