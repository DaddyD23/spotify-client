import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from './api';
import { ApiError, type Playback, type Playlist, type RepeatMode, type Track } from './api';
import {
  handleRedirect,
  hasSession,
  isConfigured,
  login,
  logout,
  missingScopes,
  REDIRECT_URI,
} from './auth';
import PlayerBar from './components/PlayerBar';
import PlaylistsView, { canEdit } from './components/PlaylistsView';
import QueueView from './components/QueueView';
import SearchView from './components/SearchView';
import SecurityView from './components/SecurityView';
import type { MenuItem } from './components/TrackList';
import { isThisBrowser, startWebPlayer, type WebPlayer } from './webPlayer';

type Tab = 'search' | 'playlists' | 'queue' | 'security';
type Status = 'loading' | 'loggedOut' | 'ready';
type Toast = { kind: 'error' | 'info'; text: string } | null;
type User = { id: string; name: string };

const TABS: { id: Tab; label: string }[] = [
  { id: 'search', label: 'Search' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'queue', label: 'Queue' },
  { id: 'security', label: 'Security' },
];
const POLL_MS = 5000;
const NEXT_REPEAT: Record<RepeatMode, RepeatMode> = { off: 'context', context: 'track', track: 'off' };

class NeedsRelogin extends Error {}

// Run start-up once, even though React's dev mode mounts components twice.
// A login code can only be exchanged once, so this must not run twice.
let startup: Promise<User | null> | null = null;
function runStartup(): Promise<User | null> {
  startup ??= (async () => {
    await handleRedirect();
    if (!hasSession()) return null;
    const me = await api.getMe();
    // Sessions from an older version of the app lack the newer permissions.
    if (missingScopes()) throw new NeedsRelogin();
    return { id: me?.id ?? '', name: me?.display_name || me?.id || '' };
  })();
  return startup;
}

function describeError(e: unknown): string {
  if (e instanceof NeedsRelogin) return 'This version adds new features that need extra permissions. Please log in again.';
  if (e instanceof ApiError) {
    if (e.message === 'NO_DEVICE') return 'No active Spotify device. Wait a moment for the in-browser player, or open Spotify on another device.';
    if (e.status === 403) return 'Spotify refused that action. It needs Premium, and your account must be listed under "User Management" in the developer dashboard.';
    return e.message;
  }
  return e instanceof Error ? e.message : 'Something went wrong.';
}

export default function App() {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User>({ id: '', name: '' });
  const [tab, setTab] = useState<Tab>('search');
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [playbackAt, setPlaybackAt] = useState(Date.now());
  const [playlists, setPlaylists] = useState<Playlist[] | null>(null);
  const [webDeviceId, setWebDeviceId] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const webPlayer = useRef<WebPlayer | null>(null);
  const refreshTimer = useRef<number | undefined>(undefined);
  const volumeTimer = useRef<number | undefined>(undefined);

  const showError = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) {
      logout();
      setStatus('loggedOut');
      return;
    }
    setToast({ kind: 'error', text: describeError(e) });
  }, []);
  const showInfo = useCallback((text: string) => setToast({ kind: 'info', text }), []);

  // Info messages fade out on their own; errors stay until dismissed.
  useEffect(() => {
    if (toast?.kind !== 'info') return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  // Start-up: finish a login if we just came back from Spotify, then load the user.
  useEffect(() => {
    (async () => {
      try {
        const me = await runStartup();
        if (me === null) return setStatus('loggedOut');
        setUser(me);
        setStatus('ready');
      } catch (e) {
        logout();
        setToast({ kind: 'error', text: describeError(e) });
        setStatus('loggedOut');
      }
    })();
  }, []);

  const refreshPlayback = useCallback(async () => {
    try {
      const p = await api.getPlayback();
      setPlayback(p);
      setPlaybackAt(Date.now());
    } catch (e) {
      showError(e);
    }
  }, [showError]);

  // Coalesce bursts of updates (the web player fires several per action).
  const scheduleRefresh = useCallback(
    (delay = 300) => {
      clearTimeout(refreshTimer.current);
      refreshTimer.current = window.setTimeout(refreshPlayback, delay);
    },
    [refreshPlayback],
  );

  const loadPlaylists = useCallback(async () => {
    try {
      setPlaylists(await api.getPlaylists());
    } catch (e) {
      showError(e);
    }
  }, [showError]);

  // Poll what's playing, but only while the tab is visible (saves API quota).
  useEffect(() => {
    if (status !== 'ready') return;
    refreshPlayback();
    loadPlaylists();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refreshPlayback();
    }, POLL_MS);
    document.addEventListener('visibilitychange', refreshPlayback);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshPlayback);
    };
  }, [status, refreshPlayback, loadPlaylists]);

  // Start the in-browser player once logged in.
  useEffect(() => {
    if (status !== 'ready') return;
    let cancelled = false;
    let player: WebPlayer | null = null;
    startWebPlayer({
      onReady: async (deviceId) => {
        if (cancelled) return;
        setWebDeviceId(deviceId);
        try {
          // If nothing is playing anywhere, make this browser the active device.
          if (!(await api.getPlayback())) await api.transferPlayback(deviceId, false);
        } catch {
          /* not critical: the user can still pick the device manually */
        }
        scheduleRefresh(800);
      },
      onNotReady: () => !cancelled && setWebDeviceId(null),
      onStateChange: () => !cancelled && scheduleRefresh(),
      onError: (message) => !cancelled && setToast({ kind: 'error', text: message }),
    })
      .then((p) => {
        player = p;
        if (cancelled) p.disconnect();
        else webPlayer.current = p;
      })
      .catch((e) => !cancelled && showError(e));
    return () => {
      cancelled = true;
      player?.disconnect();
      webPlayer.current = null;
      setWebDeviceId(null);
    };
  }, [status, scheduleRefresh, showError]);

  // Run a player action, then refresh shortly after so the UI catches up.
  const act = useCallback(
    async (fn: () => Promise<unknown>) => {
      // Browsers only allow audio to start from a click or key press, so
      // "unlock" the in-browser player while we're still inside that event.
      webPlayer.current?.activateElement?.()?.catch(() => {});
      try {
        await fn();
        scheduleRefresh(400);
      } catch (e) {
        showError(e);
      }
    },
    [scheduleRefresh, showError],
  );

  const livePosition = useCallback(() => {
    if (!playback) return 0;
    const base = playback.progress_ms ?? 0;
    return playback.is_playing ? base + (Date.now() - playbackAt) : base;
  }, [playback, playbackAt]);

  const seekTo = useCallback(
    (ms: number) => {
      const duration = playback?.item?.duration_ms ?? 0;
      const target = Math.max(0, Math.min(ms, Math.max(0, duration - 1000)));
      // Move the bar right away instead of waiting for Spotify to confirm.
      setPlayback((p) => (p ? { ...p, progress_ms: target } : p));
      setPlaybackAt(Date.now());
      act(() => api.seek(target));
    },
    [act, playback?.item?.duration_ms],
  );

  const setVolume = useCallback(
    (percent: number) => {
      // On this browser, change volume locally (instant, no API call).
      if (webPlayer.current && playback && isThisBrowser(playback.device, webDeviceId)) {
        webPlayer.current.setVolume(percent / 100);
        return;
      }
      // On other devices, wait until the slider stops moving, then send once.
      clearTimeout(volumeTimer.current);
      volumeTimer.current = window.setTimeout(() => {
        api.setVolume(percent).catch(showError);
      }, 300);
    },
    [playback, webDeviceId, showError],
  );

  const toggle = useCallback(
    () => act(() => (playback?.is_playing ? api.pause() : api.resume())),
    [act, playback?.is_playing],
  );
  const playTrack = useCallback(
    (t: Track, contextUri?: string) =>
      act(() => api.playTrack(t.uri, contextUri, webDeviceId ?? undefined)),
    [act, webDeviceId],
  );

  const addToQueue = useCallback(
    async (t: Track) => {
      try {
        await api.addToQueue(t.uri);
        showInfo(`Added “${t.name}” to the queue`);
      } catch (e) {
        showError(e);
      }
    },
    [showInfo, showError],
  );

  const addToPlaylist = useCallback(
    async (p: Playlist, t: Track) => {
      try {
        await api.addToPlaylist(p.id, [t.uri]);
        showInfo(`Added “${t.name}” to ${p.name}`);
        loadPlaylists();
      } catch (e) {
        showError(e);
      }
    },
    [showInfo, showError, loadPlaylists],
  );

  // The ⋯ menu shown on every song.
  const menuFor = useCallback(
    (t: Track): MenuItem[] => {
      const editable = (playlists ?? []).filter((p) => canEdit(p, user.id));
      return [
        { label: 'Add to queue', onSelect: () => addToQueue(t) },
        { heading: 'Add to playlist' },
        ...(editable.length
          ? editable.map((p) => ({ label: p.name, onSelect: () => addToPlaylist(p, t) }))
          : [{ heading: 'Create a playlist in the Playlists tab first' }]),
      ];
    },
    [playlists, user.id, addToQueue, addToPlaylist],
  );

  // Keyboard shortcuts.
  useEffect(() => {
    if (status !== 'ready') return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Space') {
        e.preventDefault();
        toggle();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (e.shiftKey) act(api.next);
        else seekTo(livePosition() + 10_000);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (e.shiftKey) act(api.previous);
        else seekTo(livePosition() - 10_000);
      } else if (e.key === '/') {
        e.preventDefault();
        setTab('search');
        setTimeout(() => searchRef.current?.focus(), 0);
      } else if (e.key === 'q') setTab('queue');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [status, toggle, act, seekTo, livePosition]);

  if (status === 'loading') return <div className="center muted">Loading…</div>;

  if (status === 'loggedOut') {
    return (
      <div className="center login">
        <h1>Spotify Client</h1>
        <p className="muted">A lightweight, security-first Spotify player.</p>
        {toast && <p className="error">{toast.text}</p>}
        {isConfigured() ? (
          <button className="primary" onClick={() => login().catch(showError)}>
            Log in with Spotify
          </button>
        ) : (
          <p className="error">
            No Client ID set. Copy <code>.env.example</code> to <code>.env</code>, add your
            Client ID, and restart <code>npm run dev</code>.
          </p>
        )}
        <p className="muted small">
          Redirect URI to register in the Spotify dashboard: <code>{REDIRECT_URI}</code>
        </p>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="top">
        <nav>
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'tab active' : 'tab'} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
        <div className="user">
          <span className={webDeviceId ? 'pill on' : 'pill'} title="In-browser player status">
            {webDeviceId ? '● Browser player ready' : '○ Browser player loading'}
          </span>
          <span className="muted">{user.name}</span>
          <button
            className="link"
            onClick={() => {
              webPlayer.current?.disconnect();
              logout();
              setPlayback(null);
              setStatus('loggedOut');
            }}
          >
            Log out
          </button>
        </div>
      </header>

      {toast && (
        <div className={toast.kind === 'error' ? 'toast' : 'toast info'} role={toast.kind === 'error' ? 'alert' : 'status'}>
          {toast.text}
          <button className="link" onClick={() => setToast(null)} aria-label="Dismiss">✕</button>
        </div>
      )}

      <main>
        {tab === 'search' && (
          <SearchView
            inputRef={searchRef}
            currentId={playback?.item?.id}
            onPlay={(t) => playTrack(t)}
            onError={showError}
            menuFor={menuFor}
          />
        )}
        {tab === 'playlists' && (
          <PlaylistsView
            playlists={playlists}
            userId={user.id}
            currentId={playback?.item?.id}
            onPlay={playTrack}
            onError={showError}
            onInfo={showInfo}
            onPlaylistsChanged={loadPlaylists}
            menuFor={menuFor}
          />
        )}
        {tab === 'queue' && (
          <QueueView current={playback?.item} onPlay={(t) => playTrack(t)} onError={showError} menuFor={menuFor} />
        )}
        {tab === 'security' && <SecurityView />}
      </main>

      <PlayerBar
        playback={playback}
        playbackAt={playbackAt}
        webDeviceId={webDeviceId}
        onToggle={toggle}
        onNext={() => act(api.next)}
        onPrevious={() => act(api.previous)}
        onSeek={seekTo}
        onVolume={setVolume}
        onShuffle={() => act(() => api.setShuffle(!playback?.shuffle_state))}
        onRepeat={() => act(() => api.setRepeat(NEXT_REPEAT[playback?.repeat_state ?? 'off']))}
        onTransfer={(id) => act(() => api.transferPlayback(id, true))}
        onError={showError}
      />
    </div>
  );
}
