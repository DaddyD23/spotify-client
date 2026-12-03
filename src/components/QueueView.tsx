import { useCallback, useEffect, useState } from 'react';
import * as api from '../api';
import type { Track } from '../api';
import TrackList, { type MenuItem } from './TrackList';

type Props = {
  current: Track | null | undefined;
  onPlay: (track: Track) => void;
  onError: (e: unknown) => void;
  menuFor: (track: Track) => MenuItem[];
};

export default function QueueView({ current, onPlay, onError, menuFor }: Props) {
  const [queue, setQueue] = useState<Track[] | null>(null);

  const load = useCallback(() => {
    api.getQueue().then(setQueue).catch(onError);
  }, [onError]);

  // Reload whenever the song changes, since the queue moves along with it.
  useEffect(load, [load, current?.id]);

  return (
    <section>
      <div className="row between">
        <h2>Now playing</h2>
        <button className="link" onClick={load}>Refresh</button>
      </div>
      {current ? (
        <TrackList tracks={[current]} currentId={current.id} onPlay={onPlay} menuFor={menuFor} />
      ) : (
        <p className="muted">Nothing playing.</p>
      )}

      <h2>Next up</h2>
      {queue === null && <p className="muted">Loading…</p>}
      {queue?.length === 0 && (
        <p className="muted">The queue is empty. Use ⋯ → Add to queue on any song.</p>
      )}
      {queue && queue.length > 0 && (
        <TrackList tracks={queue} onPlay={onPlay} menuFor={menuFor} />
      )}
      <p className="muted small">
        Spotify also lists upcoming songs from the playlist or album that's playing here.
      </p>
    </section>
  );
}
