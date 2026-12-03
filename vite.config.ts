import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Content Security Policy for the production build. It tells the browser to
// only run our own scripts and only talk to Spotify, which blunts XSS: even if
// something malicious got into the page, it could not load outside code or
// send tokens to another server.
// It is added at build time only, because Vite's dev server needs inline
// scripts and a websocket for hot reload.
const CSP = [
  "default-src 'self'",
  // Spotify's in-browser player loads its script and a hidden frame from sdk.scdn.co.
  "script-src 'self' https://sdk.scdn.co",
  "frame-src https://sdk.scdn.co",
  "style-src 'self'",
  "img-src 'self' data: https://*.scdn.co https://*.spotifycdn.com",
  "media-src 'self' blob: https://*.scdn.co https://*.spotifycdn.com",
  "connect-src 'self' https://accounts.spotify.com https://api.spotify.com https://*.spotify.com wss://*.spotify.com https://*.scdn.co https://*.spotifycdn.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function cspPlugin(): Plugin {
  return {
    name: 'inject-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<head>',
        `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      );
    },
  };
}

export default defineConfig({
  // GitHub Pages serves the app from /<repo-name>/; the deploy workflow sets this.
  base: process.env.VITE_BASE || '/',
  plugins: [react(), cspPlugin()],
  server: {
    // Spotify only accepts http:// redirect URIs on the loopback IP, not "localhost".
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
});
