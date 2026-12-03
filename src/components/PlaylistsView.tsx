import { useState, type FormEvent } from 'react';
import * as api from '../api';
import { ApiError, type Playlist, type Track } from '../api';
import { pickImage } from '../util';
import TrackList, { type MenuItem } from './TrackList';

type Props = {
  playlists: Playlist[] | null;
  userId: string;
  currentId?: string;
  onPlay: (track: Track, contextUri?: string) => void;
  onError: (e: unknown) => void;
  onInfo: (message: string) => void;
  onPlaylistsChanged: () => Promise<void>;
  menuFor: (track: Track) => MenuItem[];
};

export const canEdit = (p: Playlist, userId: string) => p.owner.id === userId || p.collaborative;

export default function PlaylistsView(props: Props) {
  const { playlists, userId, currentId, onPlay, onError, onInfo, onPlaylistsChanged, menuFor } = props;
  const [open, setOpen] = useState<Playlist | null>(null);
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [note, setNote] = useState('');
  const [creating, setCreating] = useState(false);

  async function loadTracks(p: Playlist) {
    try {
      setTracks(await api.getPlaylistTracks(p.id));
    } catch (e) {
      setTracks([]);
      if (e instanceof ApiError && e.status === 403) {
        setNote('Spotify only lets developer apps open playlists you own or collaborate on.');
      } else onError(e);
    }
  }

  function openPlaylist(p: Playlist) {
    setOpen(p);
    setTracks(null);
    setNote('');
    loadTracks(p);
  }

  async function remove(p: Playlist, t: Track) {
    try {
      await api.removeFromPlaylist(p.id, t.uri);
      onInfo(`Removed “${t.name}” from ${p.name}`);
      await Promise.all([loadTracks(p), onPlaylistsChanged()]);
    } catch (e) {
      onError(e);
    }
  }

  if (open) {
    const editable = canEdit(open, userId);
    return (
      <section>
        <button className="link" onClick={() => setOpen(null)}>← All playlists</button>
        <h2>{open.name}</h2>
        {tracks === null && <p className="muted">Loading…</p>}
        {note && <p className="muted">{note}</p>}
        {tracks?.length === 0 && !note && (
          <p className="muted">This playlist is empty. Add songs from Search with the ⋯ button.</p>
        )}
        {tracks && (
          <TrackList
            tracks={tracks}
            currentId={currentId}
            onPlay={(t) => onPlay(t, open.uri)}
            menuFor={(t) => [
              ...menuFor(t),
              ...(editable
                ? [{ label: 'Remove from this playlist', danger: true, onSelect: () => remove(open, t) }]
                : []),
            ]}
          />
        )}
      </section>
    );
  }

  return (
    <section>
      {creating && (
        <CreateForm
          onCancel={() => setCreating(false)}
          onCreated={async (p) => {
            setCreating(false);
            onInfo(`Created playlist “${p.name}”`);
            await onPlaylistsChanged();
          }}
          onError={onError}
        />
      )}
      {playlists === null && <p className="muted">Loading…</p>}
      <div className="grid">
        {!creating && (
          <button className="card card-new" onClick={() => setCreating(true)}>
            <div className="card-blank">＋</div>
            <span className="card-title">New playlist</span>
            <span className="muted small">Create and fill it from Search</span>
          </button>
        )}
        {playlists?.map((p) => (
          <button key={p.id} className="card" onClick={() => openPlaylist(p)}>
            {pickImage(p.images, 160) ? (
              <img src={pickImage(p.images, 160)} alt="" />
            ) : (
              <div className="card-blank">♪</div>
            )}
            <span className="card-title">{p.name}</span>
            <span className="muted small">
              {(p.items ?? p.tracks)?.total ?? 0} songs · {p.owner.display_name ?? 'Unknown'}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function CreateForm({
  onCancel,
  onCreated,
  onError,
}: {
  onCancel: () => void;
  onCreated: (p: Playlist) => void;
  onError: (e: unknown) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const p = await api.createPlaylist(name.trim(), description.trim(), isPublic);
      if (p) onCreated(p);
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="create" onSubmit={submit}>
      <h2>New playlist</h2>
      <input
        placeholder="Name"
        value={name}
        maxLength={100}
        onChange={(e) => setName(e.target.value)}
        autoFocus
        required
      />
      <input
        placeholder="Description (optional)"
        value={description}
        maxLength={300}
        onChange={(e) => setDescription(e.target.value)}
      />
      <label className="check">
        <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
        Public (anyone with the link can see it)
      </label>
      <div className="row">
        <button type="submit" className="primary small-btn" disabled={busy || !name.trim()}>
          {busy ? 'Creating…' : 'Create'}
        </button>
        <button type="button" className="link" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
