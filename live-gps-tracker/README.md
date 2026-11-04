# Live GPS Tracker (single Android sender + private web dashboard)

Stack: Expo React Native Android app, Node.js/Express, Socket.IO, React, Leaflet/OpenStreetMap, Render.

## What it does
- The Android app sends its GPS position to the backend using a private device token.
- The backend broadcasts updates over Socket.IO.
- The React website requires a dashboard password and displays the live marker and recent route.
- Android background updates use Expo Location's foreground service notification.

## Important limitations
- The backend stores recent route points in memory only. A Render restart/redeploy clears route history and latest position. Add PostgreSQL if you need durable history.
- Background location is best-effort, not guaranteed at an exact 10-second interval. Android version, vendor battery controls, permissions, GPS signal and connectivity can delay updates.
- Expo Go is not sufficient for background location testing. Build a development/preview APK or production APK with EAS.
- This is designed for a phone owner who knowingly enables location sharing. Keep the device token private and do not publish it in a public repository.

## 1. Create secrets
Generate two separate long random strings (32+ characters is recommended). Example command:
```bash
# macOS/Linux/Termux
openssl rand -hex 32
openssl rand -hex 32
```
Use one as `JWT_SECRET`, another as `DEVICE_TOKEN`. Set a strong `DASHBOARD_PASSWORD`.
Do not commit `.env` files. The Android app embeds its device token in the installed app; treat the APK as sensitive and rotate the token if the APK is shared or lost.

## 2. Deploy backend to Render
1. Push this project to a GitHub repository.
2. In Render, choose **New + → Web Service**, connect the repository.
3. Set **Root Directory** to `backend`.
4. Build command: `npm install`
5. Start command: `npm start`
6. Add environment variables:
   - `DASHBOARD_PASSWORD` = your dashboard password
   - `JWT_SECRET` = random secret (32+ characters)
   - `DEVICE_TOKEN` = separate random device token
   - `CORS_ORIGIN` = your website URL, e.g. `https://gps-dashboard.onrender.com` (you can temporarily use `*` during initial setup, then restrict it)
   - `PORT` is supplied by Render; do not hard-code it in Render settings.
7. Deploy. Copy the service URL, e.g. `https://gps-api.onrender.com`.
8. Check `https://gps-api.onrender.com/api/health`; it should return `{"ok":true,...}`.

## 3. Deploy website to Render
1. In Render choose **New + → Static Site**, connect the same repository.
2. Set **Root Directory** to `website`.
3. Build command: `npm install && npm run build`
4. Publish directory: `dist`
5. Add environment variable `VITE_API_URL` = backend URL, e.g. `https://gps-api.onrender.com`.
6. Add a rewrite rule for SPA routing if required: source `/*`, destination `/index.html`, action `Rewrite`.
7. After deployment, update backend `CORS_ORIGIN` to the exact website origin (no trailing slash), then redeploy backend.

## 4. Configure Android app
1. Install Node.js and Android build prerequisites, then open a terminal in `android-app`.
2. Copy `.env.example` to `.env`.
3. Set:
   - `EXPO_PUBLIC_API_URL=https://gps-api.onrender.com`
   - `EXPO_PUBLIC_DEVICE_TOKEN=the exact DEVICE_TOKEN from the backend service`
4. Install dependencies:
```bash
npm install
npx expo install expo-location expo-task-manager expo-battery expo-status-bar
```
5. Ensure `app.json` has a unique Android package name. Change `com.example.livegpssender` to your own reverse-domain identifier before the first build.
6. Install EAS CLI and log in:
```bash
npm install -g eas-cli
eas login
eas build:configure
```
7. Build an installable APK:
```bash
eas build --platform android --profile preview
```
For Play Store AAB use:
```bash
eas build --platform android --profile production
```
Download/install the APK from the EAS build page.

## 5. First-time phone setup
1. Open the app and tap **Start Live Tracking**.
2. Allow precise location.
3. When Android asks for background permission, choose **Allow all the time**. If not offered, open App info → Permissions → Location → Allow all the time.
4. Allow notifications. Keep the persistent tracking notification visible.
5. Disable battery optimization for this app if your phone aggressively stops background activity (Settings → Apps → Live GPS Sender → Battery → Unrestricted; labels vary by phone).
6. Open the website and enter `DASHBOARD_PASSWORD`. The map should update when the phone sends GPS points.
7. Test while the app is minimized and screen is locked. Check the Android notification to stop tracking.

## 6. Local development
Backend:
```bash
cd backend
cp .env.example .env
# fill in secrets
npm install
npm run dev
```
Website:
```bash
cd website
cp .env.example .env
# set VITE_API_URL=http://localhost:10000
npm install
npm run dev
```
Android:
```bash
cd android-app
cp .env.example .env
# set API URL reachable from the phone and DEVICE_TOKEN
npm install
npx expo install expo-location expo-task-manager expo-battery expo-status-bar
npx expo start
```
For a physical phone, `localhost` points to the phone itself. Use your computer's LAN IP for local testing, or use the deployed Render HTTPS URL.

## Security notes
- Use HTTPS in production.
- Never commit `.env`, passwords, JWT secret, or device token.
- The website password protects viewing; the device token protects GPS submission. They are separate credentials.
- The dashboard session expires after 12 hours and is stored in sessionStorage.
- The in-memory history endpoint is protected by the dashboard JWT.
- For stronger production security, add rate limiting, password hashing/secret rotation, persistent database storage and an authenticated device enrollment flow.
