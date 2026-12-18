if(typeof browser=="undefined"&&typeof chrome!=="undefined"&&chrome.runtime){var browser=chrome}

function fetchRankJson(url) {
  return fetch(browser.runtime.getURL(url)).then(function(r) {
    if (r && r.ok === false) {
      throw new Error("HTTP " + r.status);
    }
    return r.json();
  });
}

function normalizeDataPack(raw) {
  if (raw && typeof raw === "object" && Array.isArray(raw) === false && raw.records && typeof raw.records === "object" && (raw.format === "si-journal-rank" || raw.schemaVersion || raw.dataVersion || typeof raw.recordCount === "number")) {
    return { records: raw.records, dataVersion: raw.dataVersion || "" };
  }
  return { records: raw && typeof raw === "object" ? raw : {}, dataVersion: "" };
}

function localStats() {
  return fetchRankJson("data/rank-data.json")
    .then(normalizeDataPack)
    .then(function(pack) {
      return { count: Object.keys(pack.records).length, dataVersion: pack.dataVersion || "" };
    });
}

function getStats() {
  if (browser.runtime && typeof browser.runtime.sendMessage === "function") {
    return browser.runtime.sendMessage({ action: "stats" }).then(function(res) {
      if (!res || res.ok !== true) {
        throw new Error("background stats failed");
      }
      return { count: res.count, dataVersion: res.dataVersion || "" };
    }).catch(function() {
      return localStats();
    });
  }
  return localStats();
}

var countEl = document.getElementById("count");
var versionEl = document.getElementById("data-version");
var noteEl = document.getElementById("data-note");
var statusEl = document.getElementById("load-status");
var statusTextEl = document.getElementById("load-status-text");
var appVersionEl = document.getElementById("app-version");

try {
  if (browser.runtime && typeof browser.runtime.getManifest === "function") {
    var manifest = browser.runtime.getManifest();
    if (manifest && manifest.version) appVersionEl.textContent = "v" + manifest.version;
  }
} catch (error) {
  /* 版本號只是點綴，取不到就保留靜態值 */
}

function setStatus(state, text) {
  statusEl.dataset.state = state;
  statusTextEl.textContent = text;
}

getStats()
  .then(function(stats) {
    var count = Number(stats.count || 0);
    countEl.textContent = count.toLocaleString("en-US");
    versionEl.hidden = !stats.dataVersion;
    versionEl.textContent = stats.dataVersion || "";
    if (stats.dataVersion === "demo") {
      noteEl.textContent = "這是虛構的示例資料。請加入自己的 data/rank-data.json，重新載入後即可查詢實際期刊。";
      setStatus("ok", "示例模式");
      return;
    }
    noteEl.textContent = "資料已載入，可在 PubMed、Google Scholar 與出版社文章頁自動顯示期刊分區。";
    setStatus("ok", "已就緒");
  })
  .catch(function() {
    countEl.textContent = "—";
    versionEl.hidden = true;
    noteEl.textContent = "尚未安裝或讀不到資料包，請重新載入擴充功能，或確認 data/rank-data.json 存在。";
    setStatus("error", "未就緒");
  });
