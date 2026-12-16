const SEND_INTERVAL_MS = 3000;
const API_ENDPOINT = "/api/location";

const statusElement = document.getElementById("status");

let intervalId = null;
let isSending = false;
let lastPosition = null;
let sentCount = 0;

function setStatus(message) {
  if (statusElement) statusElement.textContent = message;
}

function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0
    });
  });
}

function distanceMeters(previous, current) {
  if (!previous || !current) return 0;

  const toRadians = (degrees) => degrees * Math.PI / 180;
  const earthRadius = 6371000;
  const dLat = toRadians(current.latitude - previous.latitude);
  const dLon = toRadians(current.longitude - previous.longitude);
  const lat1 = toRadians(previous.latitude);
  const lat2 = toRadians(current.latitude);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;

  return 2 * earthRadius * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function captureAndSend() {
  if (isSending) return;
  isSending = true;

  try {
    const position = await getCurrentPosition();
    const coords = position.coords;

    const payload = {
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracy: Number.isFinite(coords.accuracy) ? coords.accuracy : null,
      altitude: Number.isFinite(coords.altitude) ? coords.altitude : null,
      speed: Number.isFinite(coords.speed) ? coords.speed : null,
      heading: Number.isFinite(coords.heading) ? coords.heading : null,
      movedMeters: Number(distanceMeters(lastPosition, {
        latitude: coords.latitude,
        longitude: coords.longitude
      }).toFixed(2)),
      timestamp: new Date(position.timestamp || Date.now()).toISOString()
    };

    const response = await fetch(API_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success !== true) {
      throw new Error(result.message || `Server error (${response.status})`);
    }

    lastPosition = {
      latitude: coords.latitude,
      longitude: coords.longitude
    };
    sentCount += 1;

    setStatus(
      `Location sharing active · Sent: ${sentCount} · ` +
      `Accuracy: ±${Math.round(coords.accuracy || 0)} m · ` +
      `Last update: ${new Date().toLocaleTimeString()}`
    );
  } catch (error) {
    if (error && typeof error.code === "number") {
      const messages = {
        1: "Location permission denied. No location was sent.",
        2: "Your location is unavailable. Retrying...",
        3: "Location request timed out. Retrying..."
      };
      setStatus(messages[error.code] || "Unable to access your location.");
      if (error.code === 1) stopTracking();
    } else {
      setStatus(`Could not save location: ${error.message}. Retrying...`);
    }
  } finally {
    isSending = false;
  }
}

function startTracking() {
  if (!window.isSecureContext &&
      location.hostname !== "localhost" &&
      location.hostname !== "127.0.0.1") {
    setStatus("Location requires HTTPS. Use HTTPS or http://localhost.");
    return;
  }

  if (!("geolocation" in navigator)) {
    setStatus("This browser does not support location services.");
    return;
  }

  if (intervalId !== null) return;

  setStatus("Please allow location access in your browser to start sharing.");
  captureAndSend();
  intervalId = window.setInterval(() => {
    if (document.visibilityState === "visible") captureAndSend();
  }, SEND_INTERVAL_MS);
}

function stopTracking() {
  if (intervalId !== null) window.clearInterval(intervalId);
  intervalId = null;
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && intervalId !== null) {
    captureAndSend();
  }
});

window.addEventListener("pagehide", stopTracking);
startTracking();
