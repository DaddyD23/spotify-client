import { useEffect, useState, type RefObject } from 'react';
import { searchTracks, type Track } from '../api';
import TrackList, { type MenuItem } from './TrackList';

type Props = {
  inputRef: RefObject<HTMLInputElement | null>;
  currentId?: string;
  onPlay: (track: Track) => void;
  onError: (e: unknown) => void;
  menuFor: (track: Track) => MenuItem[];
};

export default function SearchView({ inputRef, currentId, onPlay, onError, menuFor }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);

  // Debounce: wait until typing pauses for 350 ms before calling the API,
  // which keeps us well under Spotify's rate limits.
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const tracks = await searchTracks(q.slice(0, 200));
        if (!cancelled) setResults(tracks);
      } catch (e) {
        if (!cancelled) onError(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, onError]);

  return (
    <section>
      <input
        ref={inputRef}
        className="search"
        type="search"
        placeholder="Search songs or artists  ( / )"
        value={query}
        maxLength={200}
        onChange={(e) => setQuery(e.target.value)}
        autoFocus
      />
      {loading && <p className="muted">Searching…</p>}
      {!loading && query.trim() && results.length === 0 && <p className="muted">No results.</p>}
      <TrackList tracks={results} currentId={currentId} onPlay={onPlay} menuFor={menuFor} />
    </section>
  );
}
