const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.static(__dirname));

const MAPS_FILE = path.join(__dirname, "maps.json");
const CACHE_FILE = path.join(__dirname, "cache.json");

const REFRESH_INTERVAL_MS = 1440 * 60 * 1000; // 12 hours
const BATCH_SIZE = 10;
const DELAY_BETWEEN_REQUESTS_MS = 2000;
const DELAY_BETWEEN_BATCHES_MS = 1000;

function getPreviousMapData(uid) {
  return cache.maps.find(map => map.uid === uid) || null;
}

let cache = {
  lastUpdate: null,
  isRefreshing: false,
  maps: []
}; 

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function readJsonFile(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) {
      return fallback;
    }

    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw);
  } catch (error) {
    console.error(`Failed to read ${path.basename(filePath)}:`, error.message);
    return fallback;
  }
}

function writeJsonFile(filePath, data) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
  } catch (error) {
    console.error(`Failed to write ${path.basename(filePath)}:`, error.message);
  }
}

function loadMaps() {
  const maps = readJsonFile(MAPS_FILE, []);
  if (!Array.isArray(maps)) {
    throw new Error("maps.json must contain an array");
  }
  return maps;
}

function cacheNeedsRefresh() {
  const maps = loadMaps();

  if (!Array.isArray(cache.maps)) return true;
  if (cache.maps.length !== maps.length) return true;

  const cachedUids = new Set(cache.maps.map(m => m.uid));
  for (const map of maps) {
    if (!cachedUids.has(map.uid)) {
      return true;
    }
  }

  return false;
}

function loadCache() {
  const saved = readJsonFile(CACHE_FILE, null);

  if (
    saved &&
    typeof saved === "object" &&
    Array.isArray(saved.maps)
  ) {
    cache = {
      lastUpdate: saved.lastUpdate ?? null,
      isRefreshing: false,
      maps: saved.maps
    };
  } else {
    cache = {
      lastUpdate: null,
      isRefreshing: false,
      maps: []
    };
  }
}

function saveCache() {
  writeJsonFile(CACHE_FILE, {
    lastUpdate: cache.lastUpdate,
    maps: cache.maps
  });
}

async function fetchMapWR(map) {
  try {
    const response = await fetch(
      `https://trackmania.io/api/leaderboard/map/${map.uid}`,
      {
        headers: {
          Accept: "application/json",
          "User-Agent": "trackmania-wr-tracker"
        }
      }
    );

    if (response.status === 429) {
      return {
        ...map,
        rateLimited: true,
        error: "HTTP 429"
      };
    }

    if (!response.ok) {
      return {
        ...map,
        wrHolder: null,
        wrTime: null,
        wrDate: null,
        authorTime: null,
        secondTime: null,
        secondHolder: null,
        error: `HTTP ${response.status}`
      };
    }

    const data = await response.json();
    const wr = data?.tops?.[0] ?? null;
    const second = data?.tops?.[1] ?? null;

    return {
      ...map,
      wrHolder: wr?.player?.name ?? null,
      wrTime: wr?.time ?? null, //WR time
      wrDate: wr?.timestamp ?? null, 
      secondTime: second?.time ?? null,   //second place, so technically old WR
      secondHolder: second?.player?.name ?? null,

      error: wr ? null : "No tops data"
    };
  } catch (error) {
    return {
      ...map,
      wrHolder: null,
      wrTime: null,
      wrDate: null,
      secondTime: null,
      secondHolder: null,
      authorTime: null,
      error: error.message
    };
  }
}

// The author time is on /api/map, not on the leaderboard. It's a plain number.
async function fetchAuthorTime(uid) {
  try {
    await delay(DELAY_BETWEEN_REQUESTS_MS);
    const response = await fetch(`https://trackmania.io/api/map/${uid}`, {
      headers: {
        Accept: "application/json",
        "User-Agent": "trackmania-wr-tracker"
      }
    });
    if (!response.ok) {
      console.error(`Author time for ${uid}: HTTP ${response.status}`);
      return null;
    }
    const data = await response.json();
    return data?.authorScore ?? null;
  } catch (error) {
    console.error(`Failed to get author time for ${uid}:`, error.message);
    return null;
  }
}

async function refreshCache() {
  if (cache.isRefreshing) {
    console.log("Refresh already in progress, skipping.");
    return;
  }

  cache.isRefreshing = true;
  console.log("Starting cache refresh...");

  try {
    const maps = loadMaps();
    const results = [];

    for (let i = 0; i < maps.length; i += BATCH_SIZE) {
      const batch = maps.slice(i, i + BATCH_SIZE);
      console.log(`Refreshing batch ${i / BATCH_SIZE + 1} / ${Math.ceil(maps.length / BATCH_SIZE)}`);

      for (const map of batch) {
        const freshResult = await fetchMapWR(map);
        const previous = getPreviousMapData(map.uid);

        if (freshResult.rateLimited && previous) {
          results.push({
            ...previous,
            error: "HTTP 429 (kept previous cached data)"
          });
        } else {
          results.push({
            ...freshResult,
            rateLimited: undefined
          });
        }

        // Only asked once per map, then reused from the cache
        results[results.length - 1].authorTime =
          previous?.authorTime ?? await fetchAuthorTime(map.uid);

        await delay(DELAY_BETWEEN_REQUESTS_MS);
      }

      if (i + BATCH_SIZE < maps.length) {
        await delay(DELAY_BETWEEN_BATCHES_MS);
      }
    }

    cache.maps = results;
    cache.lastUpdate = new Date().toISOString();
    saveCache();

    console.log(`Cache refresh complete. ${results.length} maps updated.`);
  } catch (error) {
    console.error("Cache refresh failed:", error.message);
  } finally {
    cache.isRefreshing = false;
  }
}

app.get("/api/wrs", (req, res) => {
  const TWELVE_HOURS = 12 * 60 * 60 * 1000;

  if (
    !cache.isRefreshing &&
    cache.lastUpdate &&
    Date.now() - new Date(cache.lastUpdate).getTime() > TWELVE_HOURS
  ) {
    console.log("Cache too old → refreshing...");
    refreshCache();
  }

  res.json({
    lastUpdate: cache.lastUpdate,
    isRefreshing: cache.isRefreshing,
    maps: cache.maps
  });
});

app.post("/api/refresh", async (req, res) => {
  if (!cache.isRefreshing) {
    refreshCache();
  }

  res.json({
    ok: true,
    message: "Refresh started",
    isRefreshing: cache.isRefreshing
  });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);

  loadCache();

  const maps = loadMaps();

  if (cache.maps.length === 0) {
    console.log("No cache found, starting initial refresh...");
    refreshCache();
  } else if (cacheNeedsRefresh()) {
    console.log("Cache does not match maps.json, refreshing...");
    refreshCache();
  } else {
    console.log(`Loaded ${cache.maps.length} cached maps.`);
    console.log(`maps.json contains ${maps.length} maps.`);
    console.log(`Last update: ${cache.lastUpdate ?? "never"}`);
    console.log("Using cached data on startup.");
  }

  setInterval(() => {
    refreshCache();
  }, REFRESH_INTERVAL_MS);
});