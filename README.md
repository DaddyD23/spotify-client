# Spotify Client

A security-first Spotify player built with React and TypeScript. It plays music
right in the browser through Spotify's official Web Playback SDK, and can also
control any of your other Spotify devices.

**Features**

- **In-browser playback:** the tab itself is a Spotify device, so no app is needed
- **Draggable seek bar** plus −10s / +30s buttons for skipping intros
- Volume, shuffle, repeat (off / all / one)
- **Device switching:** move playback between this browser, your phone, desktop or speakers
- **Queue:** see what's next and add any song to it
- **Playlists:** create new playlists, add songs from anywhere, remove songs
- Search songs and artists, click to play
- Keyboard shortcuts: `Space` play/pause, `←` / `→` seek 10s, `Shift+←` / `Shift+→` previous/next, `/` search, `q` queue
- A **Security** tab that shows exactly what the app can access and why

## Security design

This app treats your Spotify account like any other credential.

| Concern | What the app does |
|---|---|
| Secrets in the code | None. Login uses **OAuth 2.0 Authorization Code with PKCE**, the standard for apps that can't keep a secret, so there is no client secret to leak. |
| Stolen login code | PKCE means a stolen one-time code is useless without the verifier that never leaves this tab. The code is removed from the URL and history as soon as it arrives, and `no-referrer` keeps it from leaking to other sites. |
| CSRF / login mix-up | A random `state` value is checked on return, so the app only finishes logins it started. |
| Token storage | The access token lives only in memory. The refresh token is in `sessionStorage`, which the browser clears when the tab closes; **Log out** clears it immediately. Nothing goes into `localStorage` or cookies. |
| Over-broad access | Least privilege: only the scopes the features use. No listening history, library or follows. The Security tab lists each scope and why. If a session predates a new permission, the app asks you to log in again rather than failing halfway. |
| XSS | All Spotify data is rendered as text by React (no raw HTML). The production build ships a strict **Content Security Policy**: scripts only from this site and Spotify's official player (`sdk.scdn.co`), connections only to Spotify, no inline scripts or styles, no plugins. |
| Audio / DRM | Playback goes through Spotify's own Web Playback SDK in a sandboxed frame. The app never touches audio data. |
| Rate limits | Searches are debounced, the player is polled only while the tab is visible, and `429` responses are retried after the `Retry-After` delay. |

**Known limitation:** a browser app can't hide tokens from code running on its
own page, which is why the CSP and no-raw-HTML rules matter. Spotify has no
token revocation endpoint, so to fully revoke access, remove the app at
[spotify.com/account/apps](https://www.spotify.com/account/apps/).

## Run it locally

You need [Node.js](https://nodejs.org) (LTS) and a **Spotify Premium** account
(Spotify requires Premium for Development Mode apps and for playback control).

1. **Create the Spotify app.** Go to the
   [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), click
   **Create app**, and fill in:
   - Redirect URI: `http://127.0.0.1:5173/` (exactly, including the final `/`)
   - APIs used: **Web API** and **Web Playback SDK**
2. Copy the app's **Client ID**.
3. In this folder, copy `.env.example` to `.env` and paste the Client ID after
   `VITE_SPOTIFY_CLIENT_ID=`.
4. Install and start:
   ```
   npm install
   npm run dev
   ```
5. Open http://127.0.0.1:5173 and log in. Use Chrome, Edge or Firefox on a
   computer; mobile browsers block the in-browser player.

## Deploy to GitHub Pages

1. Push this project to a GitHub repository (include `package-lock.json`).
2. In the repo: **Settings → Pages → Source: GitHub Actions**.
3. **Settings → Secrets and variables → Actions → Variables → New repository
   variable**: name `SPOTIFY_CLIENT_ID`, value your Client ID. (It's a variable,
   not a secret, because the Client ID is public by design.)
4. In the Spotify dashboard, add a second Redirect URI:
   `https://<your-username>.github.io/<repo-name>/`
5. Push to `main`. The workflow builds and publishes the site.

**Letting someone else try it:** Development Mode apps allow up to five
users. Add each person's Spotify email under **User Management** in the
dashboard, or they'll get a 403.

## Project layout

```
src/
  auth.ts        PKCE login, token refresh, logout
  api.ts         All Spotify API calls, retries and error handling
  webPlayer.ts   Loads Spotify's Web Playback SDK (the in-browser player)
  App.tsx        App shell, playback state, actions, keyboard shortcuts
  components/    Search, Playlists, Queue, Security tab, player bar, track list
vite.config.ts   Dev server settings and the production CSP
.github/workflows/deploy.yml   GitHub Pages deployment
```
