# Kubo Restobar Karaoke

[Deploy on Vercel with Supabase](DEPLOYMENT.md) or follow the local SQLite instructions below.

A TV stage and phone songbook for a shared venue. No account or API key is required for the default setup. Search and playback need internet access.

## One-click start on Windows

Double-click **Start Kubo.cmd** in the project folder. The launcher checks for Node.js 22.16 or newer and npm, tries to install Node.js LTS with WinGet if needed, and installs missing packages. Allow any installation prompts. If WinGet is unavailable, install [Node.js LTS](https://nodejs.org/) and double-click the launcher again.

Kubo opens in your default browser at http://localhost:3000. Keep the terminal open while using the app. Press **Ctrl+C** in that window to stop it.

## Test from a phone or another computer

The TV host and each singer get separate numbered guides the first time they enter a room in a browser. Choose **How it works** to reopen the guide. An ordinary reload keeps the guide dismissed. A hard refresh (Ctrl+Shift+R in Chrome), clearing site data or using another browser shows it again. Browsers that send a cache bypass on every reload may show it more often.

1. Connect both devices to the same trusted network. If Windows Firewall prompts you, allow Node.js on private networks.
2. On the host, select **Launch TV stage**. Scan the QR code with your phone, or open the **Network** URL printed in the terminal and enter the room code.
3. For example, if the terminal shows `Network: http://192.168.1.42:3000`, type that full address into the phone browser. Use your own computer's address. Kubo listens on all IPv4 interfaces (`0.0.0.0`). On a phone, `localhost` points to the phone itself.

If several addresses appear, run `ipconfig` and use the IPv4 address of your active Wi-Fi or Ethernet adapter. Open that Network URL on the host before launching the stage to make the QR code use the same address.

## Manual start

Install Node.js 22.16 or newer, then run these commands in the project folder.

```sh
npm ci
npm start
```

## Run a karaoke session

1. Open http://localhost:3000 in Chrome. Choose **Launch TV stage** and connect the computer to the venue display and speakers. Keep the host browser under staff control.
2. Guests scan the QR code or visit the venue server and enter the six-digit room code. Each phone must provide a table number (1–9999). Entry is immediate. Table numbers are self-reported.
3. Guests search for a title or artist, browse suggestions or paste a YouTube link. **Queue** shows upcoming songs and estimated wait times. **My songs** lets a guest remove their own waiting requests.
4. The first song starts automatically. If the browser blocks autoplay, press Play. The player advances on completion. Guests can use **Stop my song** to end their own performance and advance automatically. Ownership is tied to the requesting browser, even at a shared table. Only the host can pause, hold the queue, skip another singer, play any queued song immediately or remove another guest’s request. Stop clears the current song and holds the queue. Resume starts the next song.
5. **End room** disconnects everyone and deletes that room. Keep the TV stage open and active. Closing it releases all guests after a four-second refresh window. If the host crashes or stops polling, the room expires after 15 seconds. Guests return to the lobby on their next poll.

The queue rotates between tables in request order within each table. Staff can set a shared limit of 1–10 waiting requests per table (default 3). Playing songs are excluded. Lowering the limit leaves accepted requests intact. Estimates assume four minutes for links without duration metadata. Remote screens refresh about every 1.2 seconds.

## Network and playback

- The QR card displays the Windows host’s current Wi-Fi name when available. Set WIFI_NAME before launch for a wired host or to override automatic detection. No password is displayed. Phones need access to the host over Wi-Fi. When opened on localhost, the QR code automatically chooses a private IPv4 address. Click the QR card to inspect it. For multiple network adapters, open the host using its actual Wi-Fi IP or set PUBLIC_URL before starting. Guest Wi-Fi isolation can prevent connections.
- The default catalog reads public YouTube search results and caches them for 15 minutes. This unofficial integration can break if YouTube changes its pages or limits requests. Direct links work independently of search. An existing YOUTUBE_API_KEY optionally switches search to the YouTube Data API v3 and its quotas.
- The privacy-enhanced YouTube player handles media. Some videos restrict embedding or require sign-in. For YouTube errors 100, 101 and 150, the stage searches by title and artist, tries up to four matching alternatives, then advances automatically if none works or search fails. Include the artist when entering a title manually. For other errors use Next or open the video separately. External playback does not advance the room queue.
- Run a single Node process with persistent storage. PORT defaults to 3000 and DB_PATH to kubo.sqlite. Rooms require an active host. A server restart allows 15 seconds for open stages to reconnect. Use a trusted venue network. Room creation is open. Before public hosting, restrict stage creation to staff, configure HTTPS, PUBLIC_URL and appropriate proxy rate limits.

## Code and tests

- app.js handles routes and QR generation. server/rooms.js handles permissions and rotation. server/sqlite.js and server/postgres.js handle storage. server/catalog.js handles song lookup.
- public/app.js handles the lobby and queue. public/player.js controls the TV player. public/songbook.js renders results and requests.
- Run `npm test` with Google Chrome installed. The isolated suite uses port 38123, an in-memory database and simulated YouTube events.
- To include live search and muted playback, start the app, then run `$env:LIVE_URL='http://localhost:3000'; npm test` in a second PowerShell window. This creates and closes a temporary room and depends on an available Dancing Queen karaoke video.
