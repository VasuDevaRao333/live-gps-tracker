# Location Tracker (HTML unchanged)

## Project structure

```text
location-tracker-project/
├── public/
│   ├── index.html       # copied from your upload; not modified
│   ├── style.css        # copied from your upload
│   └── app.js           # updated to match your existing index.html
├── data/
│   └── locations.json  # location history is saved here
├── server.js
├── package.json
└── README.md
```

## Run locally

1. Install Node.js 18 or newer.
2. Open a terminal in this project folder.
3. Run:

   ```bash
   npm install
   npm start
   ```

4. Open http://localhost:3000 and allow location access in the browser.

Location access works on `localhost` for development. On a deployed website, HTTPS is required.
The browser will show its own location permission prompt. Location updates are sent every 3 seconds
while the page is visible. Closing the page or denying permission stops sharing.

## API

- `GET /api/health` — server status
- `POST /api/location` — validate and save a coordinate
- `GET /api/location/latest` — most recently saved coordinate
- `GET /api/location/history?limit=1000` — newest records first

## JSON storage

Every accepted location is appended to `data/locations.json`. The file is created automatically
when the server starts. This is suitable for a small single-instance project. For production or
multiple server instances, use a database or persistent disk; many cloud hosts have ephemeral
filesystems and can erase JSON data during redeploys/restarts.

## Privacy and safety

Only share your own location or a person's location with their informed permission. The page uses
the browser's native geolocation permission prompt. The history endpoint is not password-protected;
do not expose this server publicly with sensitive location data until you add authentication and
access controls.


## Cloudflare Tunnel (public HTTPS URL)

The project includes `start-tunnel.sh`. It starts the backend and opens a temporary
Cloudflare Quick Tunnel, which provides an HTTPS `trycloudflare.com` address. No
Cloudflare account or named tunnel configuration is required for a temporary test URL.

### Linux / WSL

1. Install Node.js 18+ and npm.
2. Install `cloudflared` using Cloudflare's official guide:
   https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
3. In the project folder, run:

   ```bash
   chmod +x start-tunnel.sh
   ./start-tunnel.sh
   ```

4. Copy the `PUBLIC WEBSITE` HTTPS URL printed by the script.
5. Press `Ctrl+C` to stop both the backend and tunnel.

For local-only use, run `./start-local.sh` or `npm start`.

### Notes

- A Quick Tunnel URL is temporary and changes when you restart the tunnel.
- The script writes `server-output.log` and `cloudflared-output.log` for troubleshooting.
- Quick Tunnels are intended for development/testing, not a permanent production endpoint.
- Anyone who has the public URL can reach the current API. The location history API is
  not authenticated in this starter project. Do not publish or share it with sensitive
  real-world location data until authentication, authorization, retention limits, and
  secure storage are added.
- Browser geolocation requires HTTPS on public domains. The Cloudflare URL provides HTTPS.
- This script is for Bash on Linux, macOS, or WSL. On Windows, use WSL or Git Bash with
  `node`, `npm`, `curl`, and `cloudflared` installed and available in PATH.
