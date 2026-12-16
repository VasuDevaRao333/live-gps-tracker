"use strict";

const express = require("express");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "locations.json");
const PUBLIC_DIR = path.join(__dirname, "public");

const colors = {
  reset: "\x1b[0m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  dim: "\x1b[2m",
  bold: "\x1b[1m",
  magenta: "\x1b[35m"
};

const color = (value, shade) => `${colors[shade] || ""}${value}${colors.reset}`;
const timeNow = () => new Date().toLocaleTimeString();

function logInfo(message) {
  console.log(`${color("◆", "cyan")} ${color(timeNow(), "dim")} ${message}`);
}
function logSuccess(message) {
  console.log(`${color("✔", "green")} ${color(timeNow(), "dim")} ${message}`);
}
function logWarn(message) {
  console.log(`${color("!", "yellow")} ${color(timeNow(), "dim")} ${message}`);
}
function logError(message) {
  console.error(`${color("✖", "red")} ${color(timeNow(), "dim")} ${message}`);
}

function printBanner() {
  console.log("");
  console.log(color("  ╔══════════════════════════════════════════════════════╗", "cyan"));
  console.log(color("  ║", "cyan") + color("           LIVE LOCATION TRACKER  •  SERVER             ", "bold") + color("║", "cyan"));
  console.log(color("  ║", "cyan") + color("                 JSON STORAGE EDITION                  ", "magenta") + color("║", "cyan"));
  console.log(color("  ╚══════════════════════════════════════════════════════╝", "cyan"));
  console.log("");
}

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error("PORT must be an integer between 1 and 65535.");
  process.exit(1);
}

app.disable("x-powered-by");
app.use(express.json({ limit: "20kb", strict: true }));

function ensureDataFile() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ locations: [] }, null, 2), {
      encoding: "utf8",
      flag: "wx"
    });
  }
}

function readStore() {
  ensureDataFile();
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (!parsed || !Array.isArray(parsed.locations)) {
      throw new Error("Invalid locations.json structure");
    }
    return parsed;
  } catch (error) {
    throw new Error(`Could not read location database: ${error.message}`);
  }
}

function writeStore(store) {
  ensureDataFile();
  const tempFile = `${DATA_FILE}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tempFile, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tempFile, DATA_FILE);
  } finally {
    try {
      if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
    } catch (_) {
      // Preserve the original write error, if any.
    }
  }
}

function isValidCoordinate(value, min, max) {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max;
}

function optionalNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

app.get("/api/health", (_req, res) => {
  res.json({ success: true, status: "running" });
});

app.post("/api/location", (req, res) => {
  const body = req.body || {};
  const { latitude, longitude } = body;

  if (!isValidCoordinate(latitude, -90, 90) ||
      !isValidCoordinate(longitude, -180, 180)) {
    return res.status(400).json({
      success: false,
      message: "Valid numeric latitude and longitude are required."
    });
  }

  const parsedTimestamp = typeof body.timestamp === "string"
    ? Date.parse(body.timestamp)
    : NaN;

  const location = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    latitude,
    longitude,
    accuracy: optionalNumber(body.accuracy),
    altitude: optionalNumber(body.altitude),
    speed: optionalNumber(body.speed),
    heading: optionalNumber(body.heading),
    movedMeters: optionalNumber(body.movedMeters),
    timestamp: Number.isFinite(parsedTimestamp)
      ? new Date(parsedTimestamp).toISOString()
      : new Date().toISOString(),
    receivedAt: new Date().toISOString()
  };

  try {
    const store = readStore();
    store.locations.push(location);
    writeStore(store);

    logSuccess(
      `Location saved ${color(`${latitude.toFixed(6)}, ${longitude.toFixed(6)}`, "cyan")} ` +
      `${color(`#${store.locations.length}`, "dim")}`
    );

    return res.status(201).json({
      success: true,
      message: "Location saved.",
      location
    });
  } catch (error) {
    logError(`Location save failed: ${error.message}`);
    return res.status(500).json({
      success: false,
      message: "The server could not save the location."
    });
  }
});

app.get("/api/location/latest", (_req, res) => {
  try {
    const store = readStore();
    const latest = store.locations.length
      ? store.locations[store.locations.length - 1]
      : null;
    return res.json({ success: true, location: latest });
  } catch (error) {
    logError(`Latest location read failed: ${error.message}`);
    return res.status(500).json({
      success: false,
      message: "Could not read location data."
    });
  }
});

app.get("/api/location/history", (req, res) => {
  try {
    const store = readStore();
    const rawLimit = Number.parseInt(req.query.limit, 10);
    const limit = Number.isInteger(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 10000)
      : 1000;
    const locations = store.locations.slice(-limit).reverse();

    return res.json({
      success: true,
      total: store.locations.length,
      returned: locations.length,
      locations
    });
  } catch (error) {
    logError(`Location history read failed: ${error.message}`);
    return res.status(500).json({
      success: false,
      message: "Could not read location history."
    });
  }
});

app.use(express.static(PUBLIC_DIR));

app.use((err, _req, res, _next) => {
  if (err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({
      success: false,
      message: "Invalid JSON request body."
    });
  }
  logError(err.message || "Unexpected server error");
  return res.status(500).json({
    success: false,
    message: "Internal server error."
  });
});

ensureDataFile();

const server = app.listen(PORT, HOST, () => {
  printBanner();
  logSuccess(`Backend online      ${color(`http://localhost:${PORT}`, "cyan")}`);
  logSuccess(`JSON database       ${color(DATA_FILE, "cyan")}`);
  logInfo(`Health check        ${color(`http://localhost:${PORT}/api/health`, "cyan")}`);
  logInfo(`Latest location     ${color(`http://localhost:${PORT}/api/location/latest`, "cyan")}`);
  logInfo(`Location history    ${color(`http://localhost:${PORT}/api/location/history`, "cyan")}`);
  logWarn("Location endpoints have no authentication. Do not expose this server publicly with real location data.");
  console.log("");
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    logError(`Port ${PORT} is already in use. Stop the other process or choose another PORT.`);
  } else {
    logError(error.message);
  }
  process.exitCode = 1;
});

function shutdown(signal) {
  logWarn(`${signal} received. Shutting down server...`);
  server.close((error) => {
    if (error) {
      logError(error.message);
      process.exit(1);
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
