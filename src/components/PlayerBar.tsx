import { useEffect, useRef, useState, type CSSProperties } from 'react';
import * as api from '../api';
import type { Device, Playback, Track } from '../api';
import { formatTime, pickImage } from '../util';
import { isThisBrowser } from '../webPlayer';
import {
  DeviceIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  RepeatIcon,
  ShuffleIcon,
  VolumeIcon,
} from './Icons';

type Props = {
  playback: Playback | null;
  /** When `playback` was fetched, so the progress bar can move smoothly between polls. */
  playbackAt: number;
  webDeviceId: string | null;
  onToggle: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (positionMs: number) => void;
  onVolume: (percent: number) => void;
  onShuffle: () => void;
  onRepeat: () => void;
  onTransfer: (deviceId: string) => void;
  onError: (e: unknown) => void;
};

export default function PlayerBar(props: Props) {
  const { playback, playbackAt, webDeviceId } = props;
  const track = playback?.item;
  const duration = track?.duration_ms ?? 0;

  // Re-render twice a second while playing so the time and bar keep moving.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!playback?.is_playing) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [playback?.is_playing]);

  const [showArt, setShowArt] = useState(false);

  // While the user drags the seek bar, show their position instead of the live one.
  const [dragMs, setDragMs] = useState<number | null>(null);
  const base = playback?.progress_ms ?? 0;
  const live = playback?.is_playing ? base + Math.max(0, now - playbackAt) : base;
  const position = dragMs ?? Math.min(live, duration);

  function commitSeek() {
    if (dragMs === null) return;
    props.onSeek(dragMs);
    setDragMs(null);
  }

  if (!track || !playback) {
    return (
      <footer className="player">
        <p className="muted">
          {webDeviceId
            ? 'Ready to play in this browser. Pick a song to start.'
            : 'Nothing playing. Open Spotify on any device, or wait for the in-browser player to load.'}
        </p>
      </footer>
    );
  }

  const repeatLabel = { off: 'Repeat off', context: 'Repeat all', track: 'Repeat one' }[playback.repeat_state];

  return (
    <footer className="player">
      <div className="now">
        <button className="art-btn" onClick={() => setShowArt(true)} title="Show album art">
          <img src={pickImage(track.album.images, 64)} alt={`Album art for ${track.album.name}`} width={56} height={56} />
        </button>
        <div className="track-text">
          <span className="track-name">{track.name}</span>
          <span className="track-artist">{track.artists.map((a) => a.name).join(', ')}</span>
        </div>
      </div>

      <div className="controls">
        <div className="buttons">
          <button
            className={playback.shuffle_state ? 'toggle on' : 'toggle'}
            onClick={props.onShuffle}
            title={playback.shuffle_state ? 'Shuffle on' : 'Shuffle off'}
            aria-pressed={playback.shuffle_state}
          >
            <ShuffleIcon />
          </button>
          <button onClick={() => props.onSeek(Math.max(0, position - 10_000))} title="Back 10 seconds (←)" className="skip">
            −10
          </button>
          <button onClick={props.onPrevious} aria-label="Previous" title="Previous (Shift+←)"><PrevIcon /></button>
          <button className="play" onClick={props.onToggle} aria-label="Play or pause" title="Play/Pause (Space)">
            {playback.is_playing ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button onClick={props.onNext} aria-label="Next" title="Next (Shift+→)"><NextIcon /></button>
          <button onClick={() => props.onSeek(Math.min(duration - 1000, position + 30_000))} title="Skip ahead 30 seconds" className="skip">
            +30
          </button>
          <button
            className={playback.repeat_state !== 'off' ? 'toggle on' : 'toggle'}
            onClick={props.onRepeat}
            title={repeatLabel}
            aria-label={repeatLabel}
          >
            <RepeatIcon one={playback.repeat_state === 'track'} />
          </button>
        </div>
        <div className="progress">
          <span className="small time">{formatTime(position)}</span>
          <input
            type="range"
            className="seek"
            min={0}
            max={duration}
            step={1000}
            value={position}
            aria-label="Song position"
            style={{ '--pct': `${duration ? (position / duration) * 100 : 0}%` } as CSSProperties}
            onChange={(e) => setDragMs(Number(e.target.value))}
            onPointerUp={commitSeek}
            onKeyUp={commitSeek}
            onBlur={commitSeek}
          />
          <span className="small time">{formatTime(duration)}</span>
        </div>
      </div>

      {showArt && <AlbumArt track={track} onClose={() => setShowArt(false)} />}

      <div className="right">
        <DevicePicker
          current={playback.device}
          webDeviceId={webDeviceId}
          onTransfer={props.onTransfer}
          onError={props.onError}
        />
        <Volume device={playback.device} onVolume={props.onVolume} />
      </div>
    </footer>
  );
}

function Volume({ device, onVolume }: { device: Device; onVolume: (v: number) => void }) {
  const [value, setValue] = useState(device.volume_percent ?? 50);
  const dragging = useRef(false);

  // Follow the device's volume unless the user is moving the slider.
  useEffect(() => {
    if (!dragging.current && device.volume_percent !== null) setValue(device.volume_percent);
  }, [device.volume_percent, device.id]);

  const disabled = device.supports_volume === false;
  return (
    <label className="volume" title={disabled ? 'This device does not allow volume control' : `Volume ${value}%`}>
      <VolumeIcon level={value} />
      <input
        type="range"
        min={0}
        max={100}
        value={value}
        disabled={disabled}
        aria-label="Volume"
        style={{ '--pct': `${value}%` } as CSSProperties}
        onPointerDown={() => (dragging.current = true)}
        onPointerUp={() => (dragging.current = false)}
        onChange={(e) => {
          const v = Number(e.target.value);
          setValue(v);
          onVolume(v);
        }}
      />
    </label>
  );
}

function DevicePicker({
  current,
  webDeviceId,
  onTransfer,
  onError,
}: {
  current: Device;
  webDeviceId: string | null;
  onTransfer: (id: string) => void;
  onError: (e: unknown) => void;
}) {
  const [open, setOpen] = useState(false);
  const [devices, setDevices] = useState<Device[] | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setDevices(null);
    api.getDevices().then(setDevices).catch((e) => {
      setOpen(false);
      onError(e);
    });
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, onError]);

  const label = (d: Device) => (isThisBrowser(d, webDeviceId) ? 'This browser' : d.name);

  return (
    <div className="devices" ref={ref}>
      <button className="link device-btn" onClick={() => setOpen(!open)} title="Choose where to play">
        <DeviceIcon /> <span className="device-name">{label(current)}</span>
      </button>
      {open && (
        <div className="menu up" role="menu">
          <div className="menu-heading">Play on</div>
          {devices === null && <div className="menu-heading">Loading…</div>}
          {devices?.map((d) => (
            <button
              key={d.id ?? d.name}
              role="menuitem"
              className={d.is_active ? 'menu-item active' : 'menu-item'}
              disabled={!d.id}
              onClick={() => {
                setOpen(false);
                if (d.id && !d.is_active) onTransfer(d.id);
              }}
            >
              {d.is_active ? '● ' : ''}
              {label(d)} <span className="muted small">{d.type}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Full-size album art over the whole window. Click anywhere or press Escape to close. */
function AlbumArt({ track, onClose }: { track: Track; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="art-overlay" role="dialog" aria-modal="true" aria-label="Album art" onClick={onClose}>
      <img src={pickImage(track.album.images, 600)} alt={`Album art for ${track.album.name}`} />
      <div className="art-caption">
        <div className="art-title">{track.name}</div>
        <div className="muted">{track.artists.map((a) => a.name).join(', ')} · {track.album.name}</div>
      </div>
    </div>
  );
}
