# DaBrawl

DaBrawl is a browser game served by the root Node.js app. The live browser client uses the same-origin WebSocket endpoint `/ws-relay` for quickplay matchmaking, party matches, and live state broadcasts.

## Run locally

Requires Node.js 20 or newer.

```sh
npm install
npm start
```

Open `http://localhost:3000`. The server also exposes `/health` and the `/ws-relay` WebSocket endpoint.

## Render deployment

The Render Blueprint creates two services:

- **`dabrawl-web`** runs the root `server.js`, serves `index.html`, and hosts the `/ws-relay` endpoint used by the current browser game. Open the game using this service's Render URL. The client expects the relay to be on the same origin; a static GitHub Pages URL cannot host this WebSocket endpoint.
- **`dabrawl-match-server`** is a separate authoritative-server prototype in `server/`. It is not yet connected to the browser game's current relay protocol. Do not point the live client at its `/match` endpoint.

Both services are configured for Render's free plan. Free instances may sleep when idle.

## Accounts

The game uses Firebase Authentication and Firestore. New accounts use a username and password only; the app maps each username to an internal, non-deliverable Firebase sign-in address. Players do not enter a real email address.

In Firebase Console, enable **Authentication → Sign-in method → Email/Password**. Publish the repository's `firestore.rules` to the configured Firestore database so username/password accounts can create their profiles without email verification.

Existing Google accounts that are still signed in can preserve their UID and progress by opening Settings and using **ADD USERNAME PASSWORD** before signing out. Password recovery is not available for accounts without a recovery email, so players should keep their passwords safe.

## Multiplayer notes

The current client uses the root `server.js` relay. It relays presence and game events between clients but is not an authoritative anti-cheat simulation. The separate `server/` implementation is a development foundation and still requires the adapter and gameplay parity work documented in `server/CLIENT-INTEGRATION.md` before it can replace the live relay.
