import { SCOPES, getGrantedScopes } from '../auth';

export default function SecurityView() {
  const granted = new Set(getGrantedScopes());
  return (
    <section className="security">
      <h2>Permissions this app holds</h2>
      <p className="muted">
        The app asks Spotify for only what it needs. It can't read your listening history,
        follow artists, or touch your saved library, and it only edits playlists you choose.
      </p>
      <ul className="scopes">
        {SCOPES.map((s) => (
          <li key={s.scope}>
            <span className={granted.has(s.scope) ? 'dot on' : 'dot'} />
            <div>
              <code>{s.scope}</code>
              <div className="muted small">{s.why}</div>
            </div>
          </li>
        ))}
      </ul>

      <h2>How your session is protected</h2>
      <ul className="facts">
        <li><strong>No secret in the code.</strong> Login uses OAuth with PKCE, so there is no client secret to leak.</li>
        <li><strong>Login can't be hijacked.</strong> A random <code>state</code> value and a one-time PKCE verifier tie each login to this tab.</li>
        <li><strong>Token kept in memory.</strong> The access token is never written to disk or browser storage and expires within an hour.</li>
        <li><strong>Gone when the tab closes.</strong> The refresh token is in session storage, which the browser clears when you close the tab. Log out clears it immediately.</li>
        <li><strong>Locked-down page.</strong> A Content Security Policy only allows this site's own scripts, Spotify's official player, and connections to Spotify.</li>
        <li><strong>Official player only.</strong> In-browser audio comes from Spotify's own Web Playback SDK, which handles the DRM. The app never sees or saves audio.</li>
        <li><strong>Old sessions re-checked.</strong> If a session is missing a permission a new feature needs, the app asks you to log in again instead of failing halfway.</li>
      </ul>
      <p className="muted small">
        To fully revoke access, remove this app at{' '}
        <a href="https://www.spotify.com/account/apps/" target="_blank" rel="noopener noreferrer">
          spotify.com/account/apps
        </a>.
      </p>
    </section>
  );
}
