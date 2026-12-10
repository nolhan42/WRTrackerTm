const mapFolders = document.getElementById("mapFolders");

// Number of maps in each "Jump Part" folder
const MAPS_PER_FOLDER = 25;
const openFolders = new Set(); // remembers what is open between reloads
const top5TableBody = document.getElementById("top5TableBody");
const lastWrTableBody = document.getElementById("lastWrTableBody");
const statusText = document.getElementById("statusText");
const playerSearchInput = document.getElementById("playerSearch");
const searchSuggestions = document.getElementById("searchSuggestions");

let allPlayerNames = [];
let selectedPlayer = "";

const colors = [
  "#e93d31", // Champion
  "#27793f", // Author
  "#FFD700", // Gold
  "#C0C0C0", // Silver
  "#CD7F32"  // Bronze
];

const icons = [
  "Img/medalChampion.png",
  "Img/medalAuthor.png",
  "Img/medalGold.png",
  "Img/medalSilver.png",
  "Img/medalBronze.png"
];

function formatTime(ms) {
  if (typeof ms !== "number") return "-";

  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  const milliseconds = ms % 1000;

  return `${minutes}:${String(seconds).padStart(2, "0")}.${String(milliseconds).padStart(3, "0")}`;
}

function formatDate(isoString) {
  if (!isoString) return "-";
  return new Date(isoString).toLocaleString();
}

/*Date functions*/
function timeSince(dateString) {
  if (!dateString) return "-";

  const now = new Date();
  const then = new Date(dateString);

  if (Number.isNaN(then.getTime())) return "-";

  let diffMs = now - then;
  const isFuture = diffMs < 0;
  diffMs = Math.abs(diffMs);

  const min = 60 * 1000;
  const h = 60 * min;
  const d = 24 * h;
  const mo = 30 * d;
  const y = 365 * d;

  const years = Math.floor(diffMs / y);
  diffMs -= years * y;

  const months = Math.floor(diffMs / mo);
  diffMs -= months * mo;

  const days = Math.floor(diffMs / d);
  diffMs -= days * d;

  const hours = Math.floor(diffMs / h);
  diffMs -= hours * h;

  const minutes = Math.floor(diffMs / min);

  const parts = [];

  if (years > 0) parts.push(`${years} year${years > 1 ? "s" : ""}`);
  if (months > 0) parts.push(`${months} month${months > 1 ? "s" : ""}`);
  if (days > 0) parts.push(`${days} day${days > 1 ? "s" : ""}`);

  // Only show hours/minutes if duration is small
  if (years === 0 && months === 0) {
    if (hours > 0) parts.push(`${hours} hour${hours > 1 ? "s" : ""}`);
    if (minutes > 0 && days === 0) {
      parts.push(`${minutes} minute${minutes > 1 ? "s" : ""}`);
    }
  }

  if (parts.length === 0) {
    return isFuture ? "in a few seconds" : "just now";
  }

  // Limit to 2 parts max → cleaner UI
  const result = parts.slice(0, 2).join(", ");

  return isFuture ? `in ${result}` : `${result} ago`;
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

/*WR functions*/
function lastNewWrHighlight(maps) {
  let latestMap = null;
  let latestTime = 0;

  maps.forEach(map => {
    map.isNewWr = false;
    if (!map.wrDate) return;

    const wrDate = new Date(map.wrDate).getTime();
    if (Number.isNaN(wrDate)) return;

    if (wrDate > latestTime) {
      latestTime = wrDate;
      latestMap = map;
    }
  });

  if (latestMap) {
    latestMap.isNewWr = true;
  }
}

/*------------TABLE------------*/
/*Rendering functions*/
function renderTop5(maps) {
  top5TableBody.innerHTML = "";

  const counts = {};
  const playerRanks = {};

  for (const map of maps) {
    if (!map.wrHolder) continue;
    counts[map.wrHolder] = (counts[map.wrHolder] || 0) + 1;
  }

  const sortedPlayers = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  if (sortedPlayers.length === 0) {
    top5TableBody.innerHTML = `
      <tr>
        <td colspan="3">No WR data found</td>
      </tr>
    `;
    return playerRanks;
  }

  sortedPlayers.forEach(([player, count], index) => {
    const row = document.createElement("tr");

    row.style.color = colors[index];
    playerRanks[player] = index;

    row.innerHTML = `
      <td><img class="medal" src="${icons[index]}" alt=""> ${index + 1}</td>
      <td>${player}</td>
      <td>${count}</td>
    `;

    top5TableBody.appendChild(row);
  });

  return playerRanks;
}

function renderLastWRTable(maps) {
  lastWrTableBody.innerHTML = "";

  const validMaps = maps.filter(map => map.wrDate).sort((a, b) => new Date(b.wrDate) - new Date(a.wrDate)).slice(0, 5);

  if (validMaps.length === 0) {
    lastWrTableBody.innerHTML = `
      <tr>
        <td colspan="3">No WR data found</td>
      </tr>
    `;
    return;
  }

  validMaps.forEach(map => {
    const row = document.createElement("tr");
    row.style.cursor = "pointer";

    const improvement = map.secondTime && map.wrTime ? formatTime(map.secondTime - map.wrTime): "-";

    row.innerHTML = `
      <td>${map.name ?? "-"}</td>
      <td>${map.wrHolder ?? "Not found"}</td>
      <td>${improvement}</td>
      <td>${`<span class="toggle-date" style="cursor:pointer; text-decoration:underline;">${timeSince(map.wrDate)}</span>` ?? "-"}</td>
    `;

    row.addEventListener("click", () => {
      const targetRow = document.getElementById(`map-${map.number}`);
      if (targetRow) {
        targetRow.closest("details").open = true;
        targetRow.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });

    lastWrTableBody.appendChild(row);
  });
}

/*----------------------------------------MAP TABLE----------------------------------------*/
function renderFolders(maps, playerRanks) {
  const folders = new Map();

  for (const map of maps) {
    const part = Math.ceil(map.number / MAPS_PER_FOLDER);
    if (!folders.has(part)) folders.set(part, []);
    folders.get(part).push(map);
  }

  mapFolders.innerHTML = "";

  for (const [part, folderMaps] of [...folders].sort((a, b) => a[0] - b[0])) {
    const folder = document.createElement("details");
    folder.className = "folder";
    folder.open = openFolders.has(part);

    let info = `${folderMaps.length} maps`;
    if (selectedPlayer) {
      const found = folderMaps.filter(
        map => map.wrHolder?.toLowerCase() === selectedPlayer.toLowerCase()
      ).length;
      info = `${found} WR${found === 1 ? "" : "s"} / ${info}`;
    }

    folder.innerHTML = `
      <summary>
        <span>Jump Part ${part}</span>
        <span class="folder-info">${info}</span>
      </summary>
      <table>
        <thead>
          <tr><th>Map</th><th>WR Holder</th><th>WR Time</th><th>AT</th><th>Date / Status</th></tr>
        </thead>
        <tbody></tbody>
      </table>
    `;

    folder.querySelector("summary").style.backgroundImage = `linear-gradient(rgba(0,0,0,0.5), rgba(0,0,0,0.5)), url("Img/${part}.jpg")`;

    folder.addEventListener("toggle", () => {
      if (!folder.isConnected) return;
      if (folder.open) openFolders.add(part);
      else openFolders.delete(part);
    });

    renderMapRows(folder.querySelector("tbody"), folderMaps, playerRanks);
    mapFolders.appendChild(folder);
  }
}

/*-------------------------AuthorTime dif-------------------------*/
function authorTimeDiff(wr, AT){
  const loadedDif = AT - wr;

  if (loadedDif <= 0){
    return `<span style="color: red">(+${formatTime(-loadedDif)})</span>`;
  } else {
    return `<span style="color: blue">(-${formatTime(loadedDif)})</span>`;
  }
}

function renderMapRows(tableBody, maps, playerRanks) {
  for (const map of maps) {
    const row = document.createElement("tr");

    row.id = `map-${map.number}`;

    const rankIndex = playerRanks[map.wrHolder];

    if (rankIndex !== undefined) {
      row.style.color = colors[rankIndex];
      row.style.fontWeight = "bold";
    }

    if (map.isNewWr) {
      row.classList.add("new-wr");
    }

    if (selectedPlayer) {
      const isMatch =
        map.wrHolder &&
        map.wrHolder.toLowerCase() === selectedPlayer.toLowerCase();

      if (isMatch) {
        row.style.backgroundColor = "#2a2a2a";
        row.style.fontWeight = "bold";
      } else {
        row.style.opacity = "0.45";
      }
    }

    const detailsRow = document.createElement("tr");
    detailsRow.style.display = "none";

    const detailsCell = document.createElement("td");
    detailsCell.colSpan = 5;
    detailsCell.style.backgroundColor = "#181818";
    detailsCell.style.fontSize = "14px";
    detailsCell.style.padding = "10px 14px";

    detailsCell.innerHTML = map.wrDate
      ? `Exact WR date: ${escapeHtml(formatDate(map.wrDate))}`
      : `No WR date available`;

    detailsRow.appendChild(detailsCell);

    const statusCellContent = map.wrDate
      ? `<span class="toggle-date" style="cursor:pointer; text-decoration:underline;">${timeSince(map.wrDate)}</span>`
      : (map.error ?? "-");

    row.innerHTML = `
      <td>${map.name ?? "-"}</td>
      <td>${map.wrHolder ?? "Not found"}</td>
      <td>${map.wrTime != null ? formatTime(map.wrTime) + " " + authorTimeDiff(map.wrTime, map.authorTime) : "-"}</td>
      <td><img class="medal" src="Img/medalAuthor.png"> ${formatTime(map.authorTime)}</td>
      <td>${statusCellContent}</td>
    `;

    const toggleElement = row.querySelector(".toggle-date");
    if (toggleElement) {
      toggleElement.addEventListener("click", () => {
        detailsRow.style.display =
          detailsRow.style.display === "none" ? "table-row" : "none";
      });
    }

    tableBody.appendChild(row);
    tableBody.appendChild(detailsRow);
  }
}

function renderStatus(lastUpdate, isRefreshing, count) {
  if (!statusText) return;

  const updated = lastUpdate ? `Last update: ${formatDate(lastUpdate)}` : "Last update: never";
  const refreshing = isRefreshing ? `Refreshing in background... ` : "Idle";

  statusText.textContent = `${updated} | ${refreshing} | ${count} maps cached`;
}

async function loadMaps() {
  try {
    const res = await fetch("/api/wrs");
    const data = await res.json();

    lastNewWrHighlight(data.maps);
    const playerRanks = renderTop5(data.maps);

    buildPlayerList(data.maps);

    renderStatus(data.lastUpdate, data.isRefreshing, data.maps.length);
    renderTop5(data.maps);
    renderLastWRTable(data.maps);
    renderFolders(data.maps, playerRanks);
  } catch (error) {
    mapFolders.textContent = `Failed to load data: ${error.message}`;

    top5TableBody.innerHTML = `
      <tr>
        <td colspan="3">Failed to load top 5</td>
      </tr>
    `;

    lastWrTableBody.innerHTML = `
      <tr>
        <td colspan="3">Failed to load last WRs</td>
      </tr>
    `;

    if (statusText) {
      statusText.textContent = "Failed to load tracker data";
    }

    console.error(error);
  }
}

/*Search bar functionality*/
function buildPlayerList(maps) {
  const uniqueNames = new Set();

  for (const map of maps) {
    if (map.wrHolder) {
      uniqueNames.add(map.wrHolder);
    }
  }

  allPlayerNames = Array.from(uniqueNames).sort((a, b) => a.localeCompare(b));
}

function renderSuggestions(filteredNames) {
  searchSuggestions.innerHTML = "";

  if (!filteredNames.length) {
    return;
  }

  filteredNames.forEach(name => {
    const item = document.createElement("div");
    item.className = "suggestion-item";
    item.textContent = name;

    item.addEventListener("click", () => {
      playerSearchInput.value = name;
      selectedPlayer = name;
      searchSuggestions.innerHTML = "";
      loadMaps();
    });

    searchSuggestions.appendChild(item);
  });
}

function setupSearch() {
  playerSearchInput.addEventListener("input", () => {
    const value = playerSearchInput.value.trim().toLowerCase();
    selectedPlayer = playerSearchInput.value.trim();

    if (!value) {
      searchSuggestions.innerHTML = "";
      loadMaps();
      return;
    }

    const filtered = allPlayerNames
      .filter(name => name.toLowerCase().includes(value))
      .slice(0, 10);

    renderSuggestions(filtered);
    loadMaps();
  });

  document.addEventListener("click", (event) => {
    if (
      event.target !== playerSearchInput &&
      !searchSuggestions.contains(event.target)
    ) {
      searchSuggestions.innerHTML = "";
    }
  });
}

/*Refresh API*/
async function triggerRefresh() {
  try {
    await fetch("/api/refresh", { method: "POST" });
    loadMaps();
  } catch (error) {
    console.error("Failed to trigger refresh:", error);
  }
}

setupSearch();
loadMaps();
setInterval(loadMaps, 30000);