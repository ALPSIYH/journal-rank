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

/* ---------- 顯示順序 ---------- */

// 組別代號與 content.js 的 DEFAULT_ORDER 一致。
var DEFAULT_ORDER = ["jcr", "if", "cn", "xr"];
var ORDER_GROUPS = {
  jcr: { name: "JCR 分區", note: "SSCI、SCI、ESCI、A&HCI", sample: "SSCI Q1" },
  "if": { name: "影響因子", note: "IF", sample: "IF 3.8" },
  cn: { name: "中文核心", note: "CSSCI、北大核心、CSCD、科技核心", sample: "CSSCI" },
  xr: { name: "新銳分區", note: "含大類 Top", sample: "新銳 1区" }
};

var orderListEl = document.getElementById("order-list");
var orderSampleEl = document.getElementById("order-sample");
var orderResetEl = document.getElementById("order-reset");
var orderLiveEl = document.getElementById("order-live");
var order = DEFAULT_ORDER.slice();

function cleanOrder(value) {
  return (Array.isArray(value) ? value : []).concat(DEFAULT_ORDER).filter(function(id, i, all) {
    return DEFAULT_ORDER.indexOf(id) >= 0 && all.indexOf(id) === i;
  });
}

function moveButton(id, step, index) {
  var button = document.createElement("button");
  button.type = "button";
  button.className = "order-move";
  button.dataset.id = id;
  button.dataset.step = String(step);
  button.textContent = step < 0 ? "↑" : "↓";
  button.setAttribute("aria-label", ORDER_GROUPS[id].name + (step < 0 ? "上移" : "下移"));
  button.disabled = step < 0 ? index === 0 : index === order.length - 1;
  button.addEventListener("click", function() {
    moveGroup(id, step);
  });
  return button;
}

function renderOrder() {
  orderListEl.textContent = "";
  order.forEach(function(id, index) {
    var row = document.createElement("li");
    var copy = document.createElement("span");
    copy.className = "order-copy";
    var name = document.createElement("span");
    name.textContent = ORDER_GROUPS[id].name;
    var note = document.createElement("small");
    note.textContent = ORDER_GROUPS[id].note;
    copy.appendChild(name);
    copy.appendChild(note);
    row.appendChild(copy);
    row.appendChild(moveButton(id, -1, index));
    row.appendChild(moveButton(id, 1, index));
    orderListEl.appendChild(row);
  });
  orderSampleEl.textContent = order.map(function(id) { return ORDER_GROUPS[id].sample; }).join(" · ");
  orderResetEl.hidden = order.join() === DEFAULT_ORDER.join();
}

function saveOrder(next, message) {
  var previous = order;
  order = next;
  renderOrder();
  return browser.storage.local.set({ itemOrder: next }).then(function() {
    orderLiveEl.textContent = message;
  }).catch(function() {
    order = previous;
    renderOrder();
    orderSampleEl.textContent = "無法儲存順序，請重新載入擴充功能後再試。";
  });
}

function moveGroup(id, step) {
  var from = order.indexOf(id);
  var to = from + step;
  if (to < 0 || to >= order.length) {
    return;
  }
  var next = order.slice();
  next.splice(from, 1);
  next.splice(to, 0, id);
  saveOrder(next, ORDER_GROUPS[id].name + "移到第 " + (to + 1) + " 位");
  // 重繪後把焦點留在同一組；到頂或到底時換到另一個方向的按鈕。
  var same = orderListEl.querySelector('[data-id="' + id + '"][data-step="' + step + '"]');
  (same.disabled ? orderListEl.querySelector('[data-id="' + id + '"][data-step="' + -step + '"]') : same).focus();
}

orderResetEl.addEventListener("click", function() {
  saveOrder(DEFAULT_ORDER.slice(), "已恢復預設順序");
  orderListEl.querySelector("button:not(:disabled)").focus();
});

renderOrder();
if (browser.storage && browser.storage.local) {
  browser.storage.local.get("itemOrder").then(function(saved) {
    order = cleanOrder(saved && saved.itemOrder);
    renderOrder();
  }).catch(function() {});
}
