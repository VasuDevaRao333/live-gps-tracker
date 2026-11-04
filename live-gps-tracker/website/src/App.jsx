import { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import { io } from 'socket.io-client';

const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const markerIcon = new L.DivIcon({
  className: 'gps-marker-wrap',
  html: '<div class="gps-marker"><span></span></div>',
  iconSize: [28, 28],
  iconAnchor: [14, 14]
});

function Recenter({ point }) {
  const map = useMap();
  useEffect(() => { if (point) map.setView([point.latitude, point.longitude], Math.max(map.getZoom(), 15)); }, [point, map]);
  return null;
}

function Login({ onLogin }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const r = await fetch(`${API}/api/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Login failed');
      onLogin(data.token);
    } catch (err) { setError(err.message || 'Could not connect to server'); }
    finally { setBusy(false); }
  }
  return <main className="login-shell"><form className="login-card" onSubmit={submit}>
    <div className="brand-mark">⌖</div><p className="eyebrow">PRIVATE DASHBOARD</p>
    <h1>Live GPS Tracker</h1><p className="muted">Enter your dashboard password to view the device location.</p>
    <label htmlFor="password">Dashboard password</label>
    <input id="password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
    {error && <p className="error">{error}</p>}
    <button disabled={busy}>{busy ? 'Signing in…' : 'Open live map'}</button>
    <p className="tiny">Only the authorized dashboard password can access this map.</p>
  </form></main>;
}

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem('gps_viewer_token') || '');
  const [point, setPoint] = useState(null);
  const [route, setRoute] = useState([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');

  function logout() { sessionStorage.removeItem('gps_viewer_token'); setToken(''); setPoint(null); setRoute([]); }

  useEffect(() => {
    if (!token) return;
    sessionStorage.setItem('gps_viewer_token', token);
    let active = true;
    const headers = { Authorization: `Bearer ${token}` };
    fetch(`${API}/api/location/history?limit=1000`, { headers })
      .then(async r => { if (r.status === 401) throw new Error('SESSION_EXPIRED'); if (!r.ok) throw new Error('Could not load location history'); return r.json(); })
      .then(data => { if (!active) return; const pts = data.locations || []; setRoute(pts); if (pts.length) setPoint(pts[pts.length - 1]); })
      .catch(e => { if (e.message === 'SESSION_EXPIRED') logout(); else setError(e.message); });

    const socket = io(API, { transports: ['websocket', 'polling'], auth: { token }, reconnection: true });
    socket.on('connect', () => { setConnected(true); setError(''); });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', err => { setConnected(false); if (err.message === 'Unauthorized') logout(); else setError('Live connection unavailable. Reconnecting…'); });
    socket.on('location:update', p => {
      if (!active) return;
      setPoint(p);
      setRoute(old => [...old, p].slice(-2000));
    });
    return () => { active = false; socket.disconnect(); };
  }, [token]);

  const center = useMemo(() => point ? [point.latitude, point.longitude] : [20.5937, 78.9629], [point]);
  if (!token) return <Login onLogin={setToken} />;
  const updated = point ? new Date(point.timestamp).toLocaleString() : 'Waiting for first GPS update';
  return <div className="app-shell">
    <header className="topbar"><div className="brand"><div className="brand-mark small">⌖</div><div><strong>Live GPS Tracker</strong><span>Single device · Private map</span></div></div>
      <div className="top-actions"><span className={`status ${connected ? 'online' : 'offline'}`}><i />{connected ? 'LIVE CONNECTED' : 'CONNECTING'}</span><button className="secondary" onClick={logout}>Sign out</button></div>
    </header>
    <main className="dashboard">
      <section className="map-panel">
        <div className="map-heading"><div><p className="eyebrow">LIVE LOCATION</p><h2>Device map</h2></div><span className="live-label"><i /> LIVE UPDATES</span></div>
        <div className="map-wrap"><MapContainer center={center} zoom={point ? 15 : 5} scrollWheelZoom>
          <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          {route.length > 1 && <Polyline positions={route.map(p => [p.latitude, p.longitude])} pathOptions={{ color: '#42d6a4', weight: 4, opacity: .8 }} />}
          {point && <><Marker position={[point.latitude, point.longitude]} icon={markerIcon}><Popup>Last reported device location<br />{updated}</Popup></Marker><Recenter point={point} /></>}
        </MapContainer>
        {!point && <div className="map-empty"><div>⌖</div><strong>No location received yet</strong><span>Start tracking in the Android app.</span></div>}
        </div>
      </section>
      <aside className="side-panel">
        <div className="device-card"><div className="device-icon">▣</div><div><span className="eyebrow">TRACKING DEVICE</span><h3>My Android phone</h3><span className="muted">Single registered sender</span></div></div>
        <div className="metric"><span>Connection</span><strong className={connected ? 'green' : 'muted'}>{connected ? 'Connected' : 'Reconnecting'}</strong></div>
        <div className="metric"><span>Last update</span><strong>{updated}</strong></div>
        <div className="metric"><span>Latitude</span><strong>{point ? point.latitude.toFixed(6) : '—'}</strong></div>
        <div className="metric"><span>Longitude</span><strong>{point ? point.longitude.toFixed(6) : '—'}</strong></div>
        <div className="metric"><span>GPS accuracy</span><strong>{point?.accuracy != null ? `±${Math.round(point.accuracy)} m` : '—'}</strong></div>
        <div className="metric"><span>Speed</span><strong>{point?.speed != null && point.speed >= 0 ? `${(point.speed * 3.6).toFixed(1)} km/h` : '—'}</strong></div>
        <div className="metric"><span>Battery (when available)</span><strong>{point?.battery != null ? `${Math.round(point.battery)}%` : '—'}</strong></div>
        {error && <p className="error">{error}</p>}
        <p className="privacy-note">Location is visible only after dashboard password sign-in. Sign out when finished.</p>
      </aside>
    </main>
    <footer>GPS updates depend on device permissions, network coverage and Android battery settings.</footer>
  </div>;
}
