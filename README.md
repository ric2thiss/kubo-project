# Kubo Karaoke

Run with Node.js 22.16+ and npm. Install with `npm ci`, then run `npm start` on the computer connected to the bar's screen and speakers.

## At the venue

1. Open the server's reachable address on port 3000, for example http://192.168.1.50:3000 on shared Wi-Fi. Replace the IP with the computer's LAN address. Do not use localhost for QR sharing. Phones must be able to reach the server.
2. Create a room. Keep this browser profile and bookmark the room URL. The host token stays in local storage. Clearing site data loses access.
3. Show **Room QR code**. Guests scan or enter the six-digit room code and supply a table number from 1 through 9999. Table numbers are self-reported.
4. Paste a YouTube video link and title. Requests appear within about two seconds. Play next takes the oldest request. Play selects a particular song. Both replace the current song. Stop clears playback. Advance manually after each song. Some videos block embedding and browsers may require clicking play.

## Hosting

Use a single Node process with persistent writable storage. Set environment variables before starting.

- PORT defaults to 3000.
- PUBLIC_URL sets the public origin encoded in QR codes. Use the same HTTPS address for the host and guests behind a reverse proxy.
- DB_PATH defaults to kubo.sqlite. Rooms expire after 24 hours without a join or queue change.
- YOUTUBE_API_KEY optionally enables YouTube Data API v3 search. Keep it server-side and monitor quota.

Room creation is open. Restrict network access to the venue or add access controls before public deployment. Rate limits use the connecting IP. Configure trusted proxy handling for your specific network before using a reverse proxy.

## Development

Server routes live in server/index.js and room persistence and rules in server/rooms.js. The browser client is in public/. Run `npm test` with Google Chrome installed. The Playwright test uses port 38123 and an in-memory database. It intercepts YouTube playback.
