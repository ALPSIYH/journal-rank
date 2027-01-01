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

/* ---------- 顯示順序與優先學科 ---------- */

// 組別代號與預設值須和 content.js 一致。
var DEFAULT_ORDER = ["jcr", "if", "cn", "xr"];
var DEFAULT_SUBJECTS = {
  jcr: ["POLITICAL SCIENCE", "INTERNATIONAL RELATIONS", "PUBLIC ADMINISTRATION"],
  xr: ["政治学", "国际关系学", "公共管理"]
};
var ORDER_GROUPS = {
  jcr: { name: "JCR 分區", note: "SSCI、SCI、ESCI、A&HCI", sample: "SSCI Q1" },
  "if": { name: "影響因子", note: "IF", sample: "IF 3.8" },
  cn: { name: "中文核心", note: "CSSCI、北大核心、CSCD、科技核心", sample: "CSSCI" },
  xr: { name: "新銳分區", note: "含大類 Top", sample: "新銳 1区" }
};
var MAX_MATCHES = 6;

var orderListEl = document.getElementById("order-list");
var orderSampleEl = document.getElementById("order-sample");
var orderResetEl = document.getElementById("order-reset");
var orderLiveEl = document.getElementById("order-live");
var settings = defaults();
var categories = { jcr: [], xr: [] };
var openGroups = {};

function defaults() {
  return {
    itemOrder: DEFAULT_ORDER.slice(),
    subjects: { jcr: DEFAULT_SUBJECTS.jcr.slice(), xr: DEFAULT_SUBJECTS.xr.slice() }
  };
}

function cleanSettings(saved) {
  var base = defaults();
  var order = Array.isArray(saved.itemOrder) ? saved.itemOrder : [];
  base.itemOrder = order.concat(DEFAULT_ORDER).filter(function(id, i, all) {
    return DEFAULT_ORDER.indexOf(id) >= 0 && all.indexOf(id) === i;
  });
  ["jcr", "xr"].forEach(function(id) {
    if (saved.subjects && Array.isArray(saved.subjects[id])) {
      base.subjects[id] = saved.subjects[id].slice();
    }
  });
  return base;
}

// JCR 學科在資料中是全大寫，顯示時改成一般大小寫。
function subjectName(subject) {
  return subject.toLowerCase().replace(/(^|[^a-z'])([a-z])/g, function(all, before, letter) {
    return before + letter.toUpperCase();
  }).replace(/\b(And|Of|The|In)\b/g, function(word, _, at) {
    return at === 0 ? word : word.toLowerCase();
  });
}

function make(tag, className, text) {
  var el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

function iconButton(key, symbol, label, disabled, onClick) {
  var button = make("button", "order-move", symbol);
  button.type = "button";
  button.dataset.key = key;
  button.setAttribute("aria-label", label);
  button.disabled = disabled;
  button.addEventListener("click", onClick);
  return button;
}

// 回傳移動後的新陣列。
function moved(list, item, step) {
  var next = list.slice();
  var from = next.indexOf(item);
  next.splice(from, 1);
  next.splice(from + step, 0, item);
  return next;
}

function addMoveButtons(row, key, name, list, item, onMove) {
  var index = list.indexOf(item);
  [-1, 1].forEach(function(step) {
    var disabled = step < 0 ? index === 0 : index === list.length - 1;
    row.appendChild(iconButton(key + ":" + step, step < 0 ? "↑" : "↓", name + (step < 0 ? "上移" : "下移"), disabled, function() {
      onMove(moved(list, item, step), name + "移到第 " + (index + step + 1) + " 位");
      // 重繪後把焦點留在同一項；到頂或到底時換到另一個方向的按鈕。
      focusKey(key + ":" + step) || focusKey(key + ":" + -step);
    }));
  });
}

function focusKey(key) {
  var found = Array.from(orderListEl.querySelectorAll("[data-key]")).find(function(el) {
    return el.dataset.key === key && !el.disabled;
  });
  if (found) found.focus();
  return Boolean(found);
}

function subjectSummary(id) {
  var list = settings.subjects[id];
  if (list.length === 0) return "優先學科：未設定，取最高分區";
  return "優先學科：" + subjectName(list[0]) + (list.length > 1 ? " 等 " + list.length + " 項" : "");
}

function saveSubjects(id, list, message) {
  var subjects = { jcr: settings.subjects.jcr, xr: settings.subjects.xr };
  subjects[id] = list;
  save({ itemOrder: settings.itemOrder, subjects: subjects }, message);
}

function renderSubjects(id) {
  var panel = make("div", "subjects");
  panel.id = "subjects-" + id;
  var list = settings.subjects[id];
  var listEl = make("ol", "subject-list");
  list.forEach(function(subject) {
    var name = subjectName(subject);
    var key = id + "/" + subject;
    var row = make("li");
    row.appendChild(make("span", "subject-name", name));
    addMoveButtons(row, key, name, list, subject, function(next, message) {
      saveSubjects(id, next, message);
    });
    row.appendChild(iconButton(key + ":x", "×", "移除" + name, false, function() {
      saveSubjects(id, list.filter(function(other) { return other !== subject; }), "已移除" + name);
      focusKey(id + "/search");
    }));
    listEl.appendChild(row);
  });
  panel.appendChild(listEl);

  var search = make("input", "subject-search");
  search.type = "search";
  search.dataset.key = id + "/search";
  search.placeholder = id === "jcr" ? "加入學科，例如 sociology" : "加入學科，例如 社会学";
  search.setAttribute("aria-label", "搜尋要加入" + ORDER_GROUPS[id].name + "的學科");
  var matches = make("div", "subject-matches");
  search.addEventListener("input", function() { renderMatches(id, search.value, matches); });
  panel.appendChild(search);
  panel.appendChild(matches);
  panel.appendChild(make("p", "subject-note", "由上而下取第一個符合的學科。都不符合時，取該刊最高的分區。"));
  return panel;
}

function renderMatches(id, query, box) {
  box.textContent = "";
  var text = query.trim().toUpperCase();
  if (!text) return;
  var found = categories[id].filter(function(subject) {
    return subject.toUpperCase().indexOf(text) >= 0 && settings.subjects[id].indexOf(subject) < 0;
  });
  // 以輸入文字開頭的學科排在前面。
  found.sort(function(a, b) {
    return (a.toUpperCase().indexOf(text) === 0 ? 0 : 1) - (b.toUpperCase().indexOf(text) === 0 ? 0 : 1);
  });
  if (found.length === 0) {
    box.appendChild(make("p", "subject-note", "資料中沒有其他符合的學科。"));
    return;
  }
  found.slice(0, MAX_MATCHES).forEach(function(subject) {
    var button = make("button", "subject-add", "＋ " + subjectName(subject));
    button.type = "button";
    button.addEventListener("click", function() {
      saveSubjects(id, settings.subjects[id].concat(subject), "已加入" + subjectName(subject));
      focusKey(id + "/search");
    });
    box.appendChild(button);
  });
  if (found.length > MAX_MATCHES) {
    box.appendChild(make("p", "subject-note", "還有 " + (found.length - MAX_MATCHES) + " 項，請多輸入幾個字。"));
  }
}

function renderOrder() {
  orderListEl.textContent = "";
  settings.itemOrder.forEach(function(id) {
    var group = ORDER_GROUPS[id];
    var item = make("li");
    var row = make("div", "order-row");
    var copy = make("span", "order-copy");
    copy.appendChild(make("span", "", group.name));
    copy.appendChild(make("small", "", group.note));
    row.appendChild(copy);
    addMoveButtons(row, id, group.name, settings.itemOrder, id, function(next, message) {
      save({ itemOrder: next, subjects: settings.subjects }, message);
    });
    item.appendChild(row);
    if (settings.subjects[id]) {
      var toggle = make("button", "subject-toggle", subjectSummary(id));
      toggle.type = "button";
      toggle.dataset.key = id + "/toggle";
      toggle.setAttribute("aria-expanded", String(Boolean(openGroups[id])));
      toggle.addEventListener("click", function() {
        openGroups[id] = !openGroups[id];
        renderOrder();
        focusKey(id + "/toggle");
      });
      item.appendChild(toggle);
      if (openGroups[id]) item.appendChild(renderSubjects(id));
    }
    orderListEl.appendChild(item);
  });
  orderSampleEl.textContent = settings.itemOrder.map(function(id) { return ORDER_GROUPS[id].sample; }).join(" · ");
  orderResetEl.hidden = JSON.stringify(settings) === JSON.stringify(defaults());
}

function save(next, message) {
  var previous = settings;
  settings = next;
  renderOrder();
  browser.storage.local.set(next).then(function() {
    orderLiveEl.textContent = message;
  }).catch(function() {
    settings = previous;
    renderOrder();
    orderSampleEl.textContent = "無法儲存設定，請重新載入擴充功能後再試。";
  });
}

orderResetEl.addEventListener("click", function() {
  save(defaults(), "已恢復預設的順序與學科");
  orderListEl.querySelector("button:not(:disabled)").focus();
});

renderOrder();
if (browser.storage && browser.storage.local) {
  browser.storage.local.get(["itemOrder", "subjects"]).then(function(saved) {
    settings = cleanSettings(saved || {});
    renderOrder();
  }).catch(function() {});
}
if (browser.runtime && typeof browser.runtime.sendMessage === "function") {
  browser.runtime.sendMessage({ action: "categories" }).then(function(res) {
    if (res && res.ok) categories = res.categories;
  }).catch(function() {});
}
