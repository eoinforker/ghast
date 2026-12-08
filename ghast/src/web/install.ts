// Imported before anything else in the web build: the windows find their one
// door, `window.ghast`, already there, as they do behind Electron's preload.
import { call, mediaURL, on, tokenFor, web } from './backend';
import { onPhone } from './shell';

(window as any).ghast = {
  call, on,
  /** A dropped or chosen file can't be named by a path in a browser; it is handed over under a ticket instead. */
  pathOf: (file: File) => tokenFor(file),
  /** Carrying a picture out of the window to the desktop is the desktop app's. */
  dragOut: () => {},
  /** Present only here: what differs when the window is a browser tab. */
  web: { media: mediaURL, phone: onPhone, picture: (hash: string) => `/files/${hash}`, site: () => web.site,
    /** A picture in a team's space: the browser's own cookie is the session, and the service checks the team. */
    teamPicture: (team: string, hash: string) => /^[a-f0-9]{24}$/.test(team) && /^[a-f0-9]{64}$/.test(hash) ? `/api/teams/${team}/files/${hash}` : '' },
};
