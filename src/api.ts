import { getAccessToken } from './auth';

const BASE = 'https://api.spotify.com/v1';

export class ApiError extends Error {
  constructor(public status: number, message: string, public reason?: string) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One place for every Spotify call: adds the token, retries once with a fresh
 * token on 401, waits and retries on 429 (rate limited), and turns errors into
 * readable messages.
 */
async function request<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  let forceRefresh = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const token = await getAccessToken(forceRefresh);
    if (!token) throw new ApiError(401, 'You are logged out.');

    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (init.body) headers['Content-Type'] = 'application/json';
    const res = await fetch(BASE + path, { ...init, headers });

    if (res.status === 401 && !forceRefresh) {
      forceRefresh = true;
      continue;
    }
    if (res.status === 429) {
      const wait = Math.min(Number(res.headers.get('Retry-After') || 1), 10);
      await sleep(wait * 1000);
      continue;
    }
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      const e = body?.error;
      throw new ApiError(res.status, e?.message || `Spotify error ${res.status}`, e?.reason);
    }
    // Player commands sometimes reply with an empty or plain-text body even on
    // success, so only parse bodies that are actually JSON.
    const text = await res.text();
    if (!text || !(res.headers.get('Content-Type') ?? '').includes('json')) return null;
    try {
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  }
  throw new ApiError(429, 'Spotify is rate limiting requests. Try again in a moment.');
}


// ---- Types (only the fields we use) ----
export type Image = { url: string; width: number | null; height: number | null };
export type Artist = { id: string; name: string };
export type Track = {
  id: string;
  uri: string;
  name: string;
  duration_ms: number;
  artists: Artist[];
  album: { name: string; images: Image[] };
};
export type Device = {
  id: string | null;
  name: string;
  type: string;
  is_active: boolean;
  volume_percent: number | null;
  supports_volume?: boolean;
};
export type RepeatMode = 'off' | 'context' | 'track';
export type Playback = {
  is_playing: boolean;
  progress_ms: number | null;
  item: Track | null;
  device: Device;
  shuffle_state: boolean;
  repeat_state: RepeatMode;
};
export type Playlist = {
  id: string;
  name: string;
  uri: string;
  collaborative: boolean;
  images: Image[] | null;
  owner: { id: string; display_name: string | null };
  items?: { total: number };
  tracks?: { total: number };
};
type Page<T> = { items: T[]; next: string | null };
type PlaylistEntry = { item?: Track | null; track?: Track | null };

const id = (s: string) => encodeURIComponent(s);
const isTrack = (t: unknown): t is Track =>
  !!t && typeof t === 'object' && 'uri' in t && 'album' in t;

// ---- User ----
export const getMe = () => request<{ display_name: string | null; id: string }>('/me');

// ---- Player ----
export const getPlayback = () => request<Playback>('/me/player'); // null when nothing is active

export const getDevices = async () =>
  (await request<{ devices: Device[] }>('/me/player/devices'))?.devices ?? [];

export const pause = () => request('/me/player/pause', { method: 'PUT' });
export const resume = () => request('/me/player/play', { method: 'PUT' });
export const next = () => request('/me/player/next', { method: 'POST' });
export const previous = () => request('/me/player/previous', { method: 'POST' });

export const seek = (positionMs: number) =>
  request(`/me/player/seek?position_ms=${Math.max(0, Math.round(positionMs))}`, { method: 'PUT' });

export const setVolume = (percent: number) =>
  request(`/me/player/volume?volume_percent=${Math.round(Math.min(100, Math.max(0, percent)))}`, {
    method: 'PUT',
  });

export const setShuffle = (on: boolean) =>
  request(`/me/player/shuffle?state=${on}`, { method: 'PUT' });

export const setRepeat = (mode: RepeatMode) =>
  request(`/me/player/repeat?state=${mode}`, { method: 'PUT' });

/** Move playback to another device (for example, this browser tab). */
export const transferPlayback = (deviceId: string, play: boolean) =>
  request('/me/player', {
    method: 'PUT',
    body: JSON.stringify({ device_ids: [deviceId], play }),
  });

/**
 * Play a track, optionally inside a playlist so "next" keeps going.
 * If no device is active, plays on `fallbackDeviceId` (this browser) or the
 * first available device.
 */
export async function playTrack(trackUri: string, contextUri?: string, fallbackDeviceId?: string) {
  const body = JSON.stringify(
    contextUri ? { context_uri: contextUri, offset: { uri: trackUri } } : { uris: [trackUri] },
  );
  try {
    await request('/me/player/play', { method: 'PUT', body });
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 404)) throw e;
    const deviceId = fallbackDeviceId ?? (await getDevices()).find((d) => d.id)?.id;
    if (!deviceId) throw new ApiError(404, 'NO_DEVICE');
    await request(`/me/player/play?device_id=${id(deviceId)}`, { method: 'PUT', body });
  }
}

// ---- Queue ----
export async function getQueue(): Promise<Track[]> {
  const res = await request<{ queue: unknown[] }>('/me/player/queue');
  return (res?.queue ?? []).filter(isTrack);
}

export async function addToQueue(trackUri: string) {
  try {
    await request(`/me/player/queue?uri=${id(trackUri)}`, { method: 'POST' });
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) throw new ApiError(404, 'NO_DEVICE');
    throw e;
  }
}

// ---- Search ----
export async function searchTracks(query: string): Promise<Track[]> {
  // Development Mode apps can get at most 10 results per search.
  const q = new URLSearchParams({ q: query, type: 'track', limit: '10' });
  return (await request<{ tracks: Page<Track> }>(`/search?${q}`))?.tracks.items ?? [];
}

// ---- Playlists ----
export async function getPlaylists(): Promise<Playlist[]> {
  return (await request<Page<Playlist>>('/me/playlists?limit=50'))?.items ?? [];
}

export async function getPlaylistTracks(playlistId: string): Promise<Track[]> {
  // Since Feb 2026, Development Mode uses /items (was /tracks), and only for
  // playlists you own or collaborate on.
  const page = await request<Page<PlaylistEntry>>(`/playlists/${id(playlistId)}/items?limit=50`);
  return (page?.items ?? []).map((e) => e.item ?? e.track ?? null).filter(isTrack);
}

export async function createPlaylist(name: string, description: string, isPublic: boolean) {
  return request<Playlist>('/me/playlists', {
    method: 'POST',
    body: JSON.stringify({ name, description, public: isPublic }),
  });
}

export const addToPlaylist = (playlistId: string, trackUris: string[]) =>
  request(`/playlists/${id(playlistId)}/items`, {
    method: 'POST',
    body: JSON.stringify({ uris: trackUris }),
  });

/** Removes every copy of the track from the playlist. */
export const removeFromPlaylist = (playlistId: string, trackUri: string) =>
  request(`/playlists/${id(playlistId)}/items`, {
    method: 'DELETE',
    body: JSON.stringify({ items: [{ uri: trackUri }] }),
  });
