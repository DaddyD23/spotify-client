import { useEffect, useRef, useState } from 'react';
import type { Track } from '../api';
import { formatTime, pickImage } from '../util';

export type MenuItem =
  | { label: string; onSelect: () => void; danger?: boolean }
  | { heading: string };

type Props = {
  tracks: Track[];
  currentId?: string;
  onPlay: (track: Track) => void;
  menuFor?: (track: Track) => MenuItem[];
};

// All text is rendered through React, which escapes it. Song or playlist names
// containing HTML can't inject code into the page.
export default function TrackList({ tracks, currentId, onPlay, menuFor }: Props) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <ul className="tracks">
      {tracks.map((t, i) => (
        <li key={`${t.id}-${i}`} className={t.id === currentId ? 'track playing' : 'track'}>
          <button className="track-btn" onClick={() => onPlay(t)} title={`Play ${t.name}`}>
            <img src={pickImage(t.album.images, 64)} alt="" width={40} height={40} />
            <span className="track-text">
              <span className="track-name">{t.name}</span>
              <span className="track-artist">{t.artists.map((a) => a.name).join(', ')}</span>
            </span>
            <span className="track-album">{t.album.name}</span>
            <span className="track-time">{formatTime(t.duration_ms)}</span>
          </button>
          {menuFor && (
            <button
              className="track-more"
              aria-label={`More options for ${t.name}`}
              aria-expanded={openIndex === i}
              onClick={() => setOpenIndex(openIndex === i ? null : i)}
            >
              ⋯
            </button>
          )}
          {menuFor && openIndex === i && (
            <Menu items={menuFor(t)} onClose={() => setOpenIndex(null)} />
          )}
        </li>
      ))}
    </ul>
  );
}

function Menu({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  // Close when clicking anywhere else or pressing Escape.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    // Wait a tick so the click that opened the menu doesn't close it.
    const timer = setTimeout(() => document.addEventListener('mousedown', onDown));
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div className="menu" ref={ref} role="menu">
      {items.map((item, i) =>
        'heading' in item ? (
          <div key={i} className="menu-heading">{item.heading}</div>
        ) : (
          <button
            key={i}
            role="menuitem"
            className={item.danger ? 'menu-item danger' : 'menu-item'}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
          >
            {item.label}
          </button>
        ),
      )}
    </div>
  );
}
