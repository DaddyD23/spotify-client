// Spotify's Web Playback SDK turns this browser tab into a Spotify speaker
// ("device"), so the app can play music without the Spotify app open.
import { getAccessToken } from './auth';

const SDK_URL = 'https://sdk.scdn.co/spotify-player.js';
export const WEB_PLAYER_NAME = 'Spotify Client (Web)';

/**
 * Is this device the player in this tab? Spotify's device list can report a
 * different ID than the SDK gave us, so fall back to the player's name.
 */
export function isThisBrowser(device: { id: string | null; name: string }, webDeviceId: string | null) {
  return !!webDeviceId && (device.id === webDeviceId || device.name === WEB_PLAYER_NAME);
}

export type WebPlayer = {
  connect(): Promise<boolean>;
  disconnect(): void;
  addListener(event: string, cb: (data: any) => void): boolean;
  setVolume(volume: number): Promise<void>;
  activateElement(): Promise<void>;
};

type PlayerOptions = {
  name: string;
  getOAuthToken: (cb: (token: string) => void) => void;
  volume?: number;
};

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void;
    Spotify?: { Player: new (options: PlayerOptions) => WebPlayer };
  }
}

let sdkLoading: Promise<void> | null = null;

function loadSdk(): Promise<void> {
  sdkLoading ??= new Promise<void>((resolve, reject) => {
    if (window.Spotify) return resolve();
    window.onSpotifyWebPlaybackSDKReady = () => resolve();
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.async = true;
    script.onerror = () => {
      sdkLoading = null;
      reject(new Error('Could not load the Spotify player.'));
    };
    document.head.appendChild(script);
  });
  return sdkLoading;
}

export type WebPlayerEvents = {
  onReady: (deviceId: string) => void;
  onNotReady: () => void;
  onStateChange: () => void;
  onError: (message: string) => void;
};

export async function startWebPlayer(events: WebPlayerEvents): Promise<WebPlayer> {
  await loadSdk();
  const player = new window.Spotify!.Player({
    name: WEB_PLAYER_NAME,
    // The SDK asks for a token when it starts and whenever the old one expires.
    // It gets the same in-memory token as the rest of the app.
    getOAuthToken: (cb) => {
      getAccessToken().then((token) => token && cb(token));
    },
    volume: 0.7,
  });

  player.addListener('ready', ({ device_id }) => events.onReady(device_id));
  player.addListener('not_ready', () => events.onNotReady());
  player.addListener('player_state_changed', () => events.onStateChange());
  player.addListener('initialization_error', ({ message }) =>
    events.onError(`This browser can't play Spotify audio: ${message}`),
  );
  player.addListener('authentication_error', () =>
    events.onError('The in-browser player could not sign in. Try logging out and back in.'),
  );
  player.addListener('account_error', () =>
    events.onError('The in-browser player needs a Spotify Premium account.'),
  );
  player.addListener('playback_error', ({ message }) => events.onError(`Playback error: ${message}`));
  player.addListener('autoplay_failed', () =>
    events.onError('Your browser blocked autoplay. Press play to start.'),
  );

  await player.connect();
  return player;
}
