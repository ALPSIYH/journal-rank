if(typeof browser=="undefined"&&typeof chrome!=="undefined"&&chrome.runtime){var browser=chrome}

(function() {
  var rankDataPromise = null;
  var RANK_DATA_URL = "data/rank-data.json";
  var RANK_DATA_SCHEMA_VERSION = 1;

  // 调试日志默认关闭：在页面控制台执行 localStorage.setItem("ljr-debug","1") 并刷新即可打开。
  var DEBUG = false;
  try {
    DEBUG = localStorage.getItem("ljr-debug") === "1";
  } catch (e) {
    DEBUG = false;
  }

  function log() {
    if (DEBUG && typeof console !== "undefined" && console.log) {
      console.log.apply(console, arguments);
    }
  }

  function normalizeDataPack(raw) {
    if (raw && typeof raw === "object" && Array.isArray(raw) === false && raw.records && typeof raw.records === "object" && (raw.format === "si-journal-rank" || raw.schemaVersion || raw.dataVersion || typeof raw.recordCount === "number")) {
      if (raw.schemaVersion && raw.schemaVersion > RANK_DATA_SCHEMA_VERSION) {
        log("[LJR] data pack schema newer than extension", raw.schemaVersion);
      }
      return raw.records;
    }
    return raw && typeof raw === "object" ? raw : {};
  }

  function fetchRankJson(url) {
    return fetch(browser.runtime.getURL(url)).then(function(r) {
      if (r && r.ok === false) {
        throw new Error("HTTP " + r.status);
      }
      return r.json();
    });
  }

  function getRankData() {
    if (rankDataPromise === null) {
      rankDataPromise = fetchRankJson(RANK_DATA_URL).then(normalizeDataPack).catch(function(err) {
        rankDataPromise = null;
        log("[LJR] data pack unavailable; no journal badges will render", err);
        throw err;
      });
    }
    return rankDataPromise;
  }

  function normalize(s) {
    if (s == null) {
      return "";
    }
    var parts = String(s).toUpperCase().split(/[^A-Z0-9&\u4e00-\u9fa5]+/);
    var kept = [];
    for (var i = 0; i < parts.length; i = i + 1) {
      if (parts[i]) {
        kept.push(parts[i]);
      }
    }
    return kept.join(" ");
  }

  function canonical(s) {
    if (s == null) {
      return "";
    }
    return normalize(String(s).replace(/&/g, " AND "));
  }

  function resolveRecord(db, rawName) {
    var key = normalize(rawName);
    if (key === "") {
      return null;
    }
    var candidates = [key];
    if (key.indexOf("THE ") === 0) {
      candidates.push(key.substring(4));
    }
    for (var c = 0; c < candidates.length; c = c + 1) {
      var cand = candidates[c];
      if (db[cand]) {
        return db[cand];
      }
      var compact = cand.replace(/[. ]+$/, "");
      if (compact !== cand && db[compact]) {
        return db[compact];
      }
    }
    var prefixKey = candidates[candidates.length - 1];
    if (prefixKey.length >= 6) {
      var matches = [];
      for (var k in db) {
        if (k.indexOf(prefixKey) === 0) {
          matches.push(k);
        }
      }
      if (matches.length === 1) {
        return db[matches[0]];
      }
    }
    return null;
  }

  var canonDbCache = null;
  var canonAmpDbCache = null;

  function getCanonDb(db) {
    if (canonDbCache === null) {
      canonDbCache = {};
      canonAmpDbCache = {};
      for (var key in db) {
        var c = canonical(key);
        var hasAmp = key.indexOf("&") >= 0;
        if (hasAmp) {
          if (!(c in canonAmpDbCache)) {
            canonAmpDbCache[c] = db[key];
          }
        } else if (!(c in canonDbCache)) {
          canonDbCache[c] = db[key];
        }
      }
      // canonical keys that only exist with "&" still need a plain fallback.
      for (var key2 in db) {
        var c2 = canonical(key2);
        if (!(c2 in canonDbCache)) {
          canonDbCache[c2] = db[key2];
        }
      }
    }
    return canonDbCache;
  }

  function resolveRecordFromVenue(db, venueText) {
    var canon = canonical(venueText);
    if (canon.length < 3) {
      return null;
    }
    var canonDb = getCanonDb(db);
    var preferAmp = String(venueText || "").indexOf("&") >= 0;
    var words = canon.split(" ");
    for (var n = words.length; n >= 1; n = n - 1) {
      var candidate = words.slice(0, n).join(" ");
      if (candidate.length < 3) {
        continue;
      }
      if (preferAmp && canonAmpDbCache && canonAmpDbCache[candidate]) {
        return canonAmpDbCache[candidate];
      }
      if (canonDb[candidate]) {
        return canonDb[candidate];
      }
    }
    return null;
  }

  function hostIs(hostname, suffix) {
    return hostname === suffix || hostname.slice(-suffix.length - 1) === "." + suffix;
  }

  function isPubMed() {
    return hostIs(location.hostname, "pubmed.ncbi.nlm.nih.gov");
  }
  function isGoogleScholar() {
    return /^(www\.)?scholar\.google\.[a-z.]+$/.test(location.hostname);
  }
  function isScholarProfile() {
    return isGoogleScholar() && location.pathname.indexOf("/citations") === 0;
  }
  function extractPubMed(text) {
    var m = text.match(/^([A-Za-z0-9&()\-' ]+?)\s*\.\s*\d{4}/);
    if (m) {
      return m[1].trim();
    }
    return "";
  }
  function extractGoogleScholar(text) {
    text = text.replace(/[\u00a0\u2009\u200a]/g, " ");
    var m = text.match(/- .*?(?=, [0-9]{4})/);
    if (m) {
      return m[0].substring(2).toUpperCase().trim();
    }
    return "";
  }


  var QRANK = { Q1: 1, Q2: 2, Q3: 3, Q4: 4 };
  var XRANK = { "1区": 1, "2区": 2, "3区": 3, "4区": 4 };

  function bestQuartile(cats, rankMap) {
    var best = "";
    var bestRank = 99;
    if (cats) {
      for (var i = 0; i < cats.length; i = i + 1) {
        var q = cats[i].quartile;
        var r = rankMap[q] || 99;
        if (r < bestRank) {
          bestRank = r;
          best = q;
        }
      }
    }
    return best;
  }

  // 優先學科可在工具列彈窗調整，預設值與 popup.js 一致。清空的列表表示一律取最高分區。
  var DEFAULT_SUBJECTS = {
    jcr: ["POLITICAL SCIENCE", "INTERNATIONAL RELATIONS", "PUBLIC ADMINISTRATION"],
    xr: ["政治学", "国际关系学", "公共管理"]
  };
  var JCR_PRIORITY = DEFAULT_SUBJECTS.jcr;
  var XR_PRIORITY = DEFAULT_SUBJECTS.xr;

  function cleanSubjects(saved, group) {
    var list = saved && saved[group];
    return Array.isArray(list) ? list : DEFAULT_SUBJECTS[group];
  }

  function priorityIndex(cat, priorityList) {
    var n = normalize(cat);
    for (var i = 0; i < priorityList.length; i = i + 1) {
      if (n === normalize(priorityList[i])) {
        return i;
      }
    }
    return priorityList.length;
  }

  function pickQuartileByPriority(cats, priorityList, rankMap) {
    var rows = dedupeCats(cats);
    for (var p = 0; p < priorityList.length; p = p + 1) {
      var matches = [];
      for (var i = 0; i < rows.length; i = i + 1) {
        if (normalize(rows[i].category) === normalize(priorityList[p])) {
          matches.push(rows[i]);
        }
      }
      if (matches.length > 0) {
        return bestQuartile(matches, rankMap);
      }
    }
    return bestQuartile(rows, rankMap);
  }

  function validQuartileRows(rows, rankMap) {
    var out = [];
    if (!rows) {
      return out;
    }
    for (var i = 0; i < rows.length; i = i + 1) {
      if (rows[i] && rankMap[rows[i].quartile]) {
        out.push(rows[i]);
      }
    }
    return out;
  }

  function jcrQuartile(record, catsField, scalarField) {
    var rows = validQuartileRows(record[catsField], QRANK);
    if (rows.length > 0) {
      return pickQuartileByPriority(rows, JCR_PRIORITY, QRANK);
    }
    return record[scalarField] || "";
  }

  function xrQuartile(record) {
    var rows = validQuartileRows(record.xrCats, XRANK);
    if (rows.length > 0) {
      return pickQuartileByPriority(rows, XR_PRIORITY, XRANK);
    }
    return record.xr || "";
  }

  // Top 是大類的標記。顯示的分區若取自小類，就不能把 Top 接在它後面。
  function xrTopMatches(record, shownQ) {
    var rows = validQuartileRows(record.xrCats, XRANK);
    if (rows.length === 0) {
      return true;
    }
    var best = XR_PRIORITY.length;
    for (var i = 0; i < rows.length; i = i + 1) {
      best = Math.min(best, priorityIndex(rows[i].category, XR_PRIORITY));
    }
    for (var j = 0; j < rows.length; j = j + 1) {
      if (rows[j].top === true && rows[j].quartile === shownQ && priorityIndex(rows[j].category, XR_PRIORITY) === best) {
        return true;
      }
    }
    return false;
  }

  function quartileClass(q) {
    var s = String(q || "").toUpperCase();
    if (s.indexOf("Q1") === 0 || s.indexOf("1") === 0) {
      return "ljr-q1";
    }
    if (s.indexOf("Q2") === 0 || s.indexOf("2") === 0) {
      return "ljr-q2";
    }
    if (s.indexOf("Q3") === 0 || s.indexOf("3") === 0) {
      return "ljr-q3";
    }
    if (s.indexOf("Q4") === 0 || s.indexOf("4") === 0) {
      return "ljr-q4";
    }
    return "ljr-q4";
  }

  function titleCaseCategory(cat) {
    var words = String(cat || "").split(" ");
    var out = [];
    for (var i = 0; i < words.length; i = i + 1) {
      var w = words[i];
      if (!w) {
        continue;
      }
      if (w.length > 3) {
        out.push(w.charAt(0) + w.substring(1).toLowerCase());
      } else {
        out.push(w);
      }
    }
    return out.join(" ");
  }

  function dedupeCats(cats) {
    var seen = {};
    var out = [];
    if (!cats) {
      return out;
    }
    for (var i = 0; i < cats.length; i = i + 1) {
      var key = (cats[i].category || "") + "|" + (cats[i].quartile || "");
      if (!seen[key]) {
        seen[key] = 1;
        out.push(cats[i]);
      }
    }
    return out;
  }

  // 顯示順序可在工具列彈窗調整，存在 storage.local。組別代號與 popup.js 一致。
  var DEFAULT_ORDER = ["jcr", "if", "cn", "xr"];
  var itemOrder = DEFAULT_ORDER.slice();

  // 忽略不認得或重複的代號，缺少的組別依預設順序補在後面。
  function cleanOrder(value) {
    var out = [];
    var all = (Array.isArray(value) ? value : []).concat(DEFAULT_ORDER);
    for (var i = 0; i < all.length; i = i + 1) {
      if (DEFAULT_ORDER.indexOf(all[i]) >= 0 && out.indexOf(all[i]) < 0) {
        out.push(all[i]);
      }
    }
    return out;
  }

  function sortByOrder(items) {
    var out = [];
    for (var i = 0; i < itemOrder.length; i = i + 1) {
      for (var j = 0; j < items.length; j = j + 1) {
        if (items[j].group === itemOrder[i]) {
          out.push(items[j]);
        }
      }
    }
    return out;
  }

  // 每一項是「標籤 + 值」，全部排成一行文字；只有分區值帶等級樣式。
  function buildBadges(record) {
    var badges = [];
    var group = "jcr";
    function push(label, value, cls) {
      badges.push({ group: group, label: label, value: value || "", cls: cls || "" });
    }
    var ssciQ = jcrQuartile(record, "ssciCats", "ssci");
    var sciQ = jcrQuartile(record, "sciCats", "sci");
    var esciQ = jcrQuartile(record, "esciCats", "esci");
    if (ssciQ && ssciQ === sciQ) {
      push("SSCI/SCI", ssciQ, quartileClass(ssciQ));
    } else {
      if (ssciQ) {
        push("SSCI", ssciQ, quartileClass(ssciQ));
      }
      if (sciQ) {
        push("SCI", sciQ, quartileClass(sciQ));
      }
    }
    if (esciQ) {
      push("ESCI", esciQ, quartileClass(esciQ));
    }
    if (record.ahci) {
      push("A&HCI");
    }
    group = "xr";
    var xrQ = xrQuartile(record);
    if (xrQ) {
      var joined = record.xrTop && xrTopMatches(record, xrQ);
      push("新銳", xrQ + (joined ? " Top" : ""), quartileClass(xrQ));
      if (record.xrTop && !joined) {
        push("大類", "Top");
      }
    } else if (record.xrTop) {
      push("新銳", "Top");
    }
    group = "cn";
    if (record.cssci) {
      push(record.cssci === "CSSCI" ? "CSSCI" : "CSSCI扩展");
    }
    if (record.pku) {
      push("北大核心");
    }
    if (record.cscd) {
      push(record.cscd === "CSCD核心库" ? "CSCD核心" : "CSCD扩展");
    }
    if (record.zhongguokejihexin) {
      push("科技核心");
    }
    group = "if";
    if (record.sciif) {
      push("IF", String(record.sciif));
    }
    return sortByOrder(badges);
  }

  function buildCategoryGroups(record) {
    var groups = [];
    function prepareRows(cats, titleCase, priorityList, rankMap) {
      var rows = validQuartileRows(dedupeCats(cats), rankMap);
      if (rows.length === 0) {
        return null;
      }
      rows.sort(function(a, b) {
        var pa = priorityIndex(a.category, priorityList);
        var pb = priorityIndex(b.category, priorityList);
        if (pa !== pb) {
          return pa - pb;
        }
        var ra = rankMap[a.quartile] || 99;
        var rb = rankMap[b.quartile] || 99;
        return ra - rb;
      });
      var prepared = [];
      for (var i = 0; i < rows.length; i = i + 1) {
        var cat = rows[i].category || "";
        prepared.push({
          cat: titleCase ? titleCaseCategory(cat) : cat,
          q: rows[i].quartile || "",
          top: rows[i].top === true
        });
      }
      return prepared;
    }
    var jcrCats = [];
    function mergeCats(src) {
      if (src) {
        for (var i = 0; i < src.length; i = i + 1) {
          jcrCats.push(src[i]);
        }
      }
    }
    mergeCats(record.sciCats);
    mergeCats(record.ssciCats);
    mergeCats(record.esciCats);
    var jcrRows = prepareRows(jcrCats, true, JCR_PRIORITY, QRANK);
    if (jcrRows) {
      groups.push({ group: "jcr", label: "JCR", rows: jcrRows });
    }
    var xrRows = prepareRows(record.xrCats, false, XR_PRIORITY, XRANK);
    if (xrRows) {
      groups.push({ group: "xr", label: "新銳", rows: xrRows });
    }
    return sortByOrder(groups);
  }

  function buildDetailEl(groups) {
    var box = document.createElement("span");
    box.className = "ljr-pop ljr-detail";
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "分類詳情");
    for (var g = 0; g < groups.length; g = g + 1) {
      var group = groups[g];
      var gdiv = document.createElement("span");
      gdiv.className = "ljr-detail-group";
      var title = document.createElement("span");
      title.className = "ljr-detail-title";
      title.textContent = group.label;
      gdiv.appendChild(title);
      for (var r = 0; r < group.rows.length; r = r + 1) {
        var row = document.createElement("span");
        row.className = "ljr-detail-row";
        var cat = document.createElement("span");
        cat.className = "ljr-detail-cat";
        cat.textContent = group.rows[r].cat;
        var q = document.createElement("span");
        q.className = "ljr-detail-q " + quartileClass(group.rows[r].q);
        q.textContent = group.rows[r].q + (group.rows[r].top ? " Top" : "");
        row.appendChild(cat);
        row.appendChild(q);
        gdiv.appendChild(row);
      }
      box.appendChild(gdiv);
    }
    return box;
  }

  // 詳情浮層掛在 <html> 上，不推擠版面，也不會被父層的 overflow 裁掉。同時只開一個。
  var openDetail = null;

  function closeDetail() {
    if (!openDetail) {
      return;
    }
    openDetail.box.remove();
    openDetail.btn.classList.remove("ljr-open");
    openDetail.btn.setAttribute("aria-expanded", "false");
    openDetail = null;
  }

  function placeDetail(box, btn) {
    if (typeof btn.getBoundingClientRect !== "function") {
      return;
    }
    var gap = 6;
    var edge = 8;
    var rects = btn.getClientRects();
    var rect = rects.length ? rects[rects.length - 1] : btn.getBoundingClientRect();
    var root = document.documentElement;
    var left = Math.max(edge, Math.min(rect.left, root.clientWidth - box.offsetWidth - edge));
    var top = rect.bottom + gap;
    if (top + box.offsetHeight > root.clientHeight && rect.top - gap - box.offsetHeight > 0) {
      top = rect.top - gap - box.offsetHeight;
    }
    box.style.setProperty("left", (left + window.scrollX) + "px", "important");
    box.style.setProperty("top", (top + window.scrollY) + "px", "important");
  }

  function toggleDetail(btn, groups) {
    var wasOpen = openDetail && openDetail.btn === btn;
    closeDetail();
    if (wasOpen) {
      return;
    }
    var box = buildDetailEl(groups);
    document.documentElement.appendChild(box);
    btn.classList.add("ljr-open");
    btn.setAttribute("aria-expanded", "true");
    openDetail = { box: box, btn: btn };
    placeDetail(box, btn);
  }

  document.addEventListener("click", function(e) {
    if (openDetail && !openDetail.box.contains(e.target) && !openDetail.btn.contains(e.target)) {
      closeDetail();
    }
  }, true);
  document.addEventListener("keydown", function(e) {
    if (openDetail && e.key === "Escape") {
      var btn = openDetail.btn;
      closeDetail();
      btn.focus();
    }
  });

  function appendBadges(holder, name, record) {
    var badges = buildBadges(record);
    if (badges.length === 0) {
      return;
    }
    var groups = buildCategoryGroups(record);
    var line = document.createElement("span");
    line.className = "ljr-line";
    var spoken = [];
    for (var i = 0; i < badges.length; i = i + 1) {
      if (i > 0) {
        // 一般空格讓長行可以在項目之間換行。
        line.appendChild(document.createTextNode(" "));
      }
      var span = document.createElement("span");
      span.className = "ljr-badge" + (badges[i].cls ? " " + badges[i].cls : "");
      span.appendChild(document.createTextNode(badges[i].label));
      if (badges[i].value) {
        span.appendChild(document.createTextNode(" "));
        var value = document.createElement("span");
        value.className = "ljr-value";
        value.textContent = badges[i].value;
        span.appendChild(value);
      }
      line.appendChild(span);
      spoken.push(span.textContent);
    }
    // 前導空格與前文隔開；換行時會自動消失，不留縮排。
    holder.appendChild(document.createTextNode(" "));
    holder.appendChild(line);
    if (groups.length === 0) {
      return;
    }
    line.classList.add("ljr-more");
    line.setAttribute("role", "button");
    line.setAttribute("tabindex", "0");
    line.setAttribute("title", "分類詳情");
    line.setAttribute("aria-label", spoken.join("，") + "。分類詳情");
    line.setAttribute("aria-expanded", "false");
    line.addEventListener("click", function() {
      toggleDetail(line, groups);
    });
    line.addEventListener("keydown", function(e) {
      if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
        e.preventDefault();
        toggleDetail(line, groups);
      }
    });
  }

  // 設定改變時就地重排已顯示的標註，不必重新整理網頁。
  function applySettings(saved) {
    var nextOrder = cleanOrder(saved.itemOrder);
    var nextJcr = cleanSubjects(saved.subjects, "jcr");
    var nextXr = cleanSubjects(saved.subjects, "xr");
    if (JSON.stringify([nextOrder, nextJcr, nextXr]) === JSON.stringify([itemOrder, JCR_PRIORITY, XR_PRIORITY])) {
      return;
    }
    itemOrder = nextOrder;
    JCR_PRIORITY = nextJcr;
    XR_PRIORITY = nextXr;
    closeDetail();
    var holders = document.querySelectorAll(".ljr-badges");
    for (var i = 0; i < holders.length; i = i + 1) {
      var source = holders[i].ljrSource;
      if (source) {
        holders[i].textContent = "";
        appendBadges(holders[i], source.name, source.record);
      }
    }
  }

  function watchSettings() {
    var storage = typeof browser !== "undefined" && browser ? browser.storage : null;
    if (!storage || !storage.local) {
      return;
    }
    function load() {
      storage.local.get(["itemOrder", "subjects"]).then(function(saved) {
        applySettings(saved || {});
      }).catch(function(err) {
        log("[LJR] settings read error", err);
      });
    }
    load();
    storage.onChanged.addListener(function(changes, area) {
      if (area === "local" && (changes.itemOrder || changes.subjects)) {
        load();
      }
    });
  }

  function addBadges(anchor, name, record, options) {
    if (record) {
      var holder = document.createElement("span");
      holder.className = "ljr-badges";
      if (options && options.extraClass) {
        holder.classList.add(options.extraClass);
      }
      holder.ljrSource = { name: name, record: record };
      appendBadges(holder, name, record);
      if (holder.childNodes.length > 0) {
        if (options && options.placement === "inside") {
          anchor.appendChild(holder);
        } else if (anchor.nextSibling) {
          anchor.parentNode.insertBefore(holder, anchor.nextSibling);
        } else {
          anchor.parentNode.appendChild(holder);
        }
      }
    }
  }

  function getCitationJournalName(item) {
    var container = item.closest ? item.closest(".gs_r") : null;
    if (container) {
      var cid = container.getAttribute("data-cid");
      if (cid) {
        var host = location.hostname;
        var url;
        if (location.href.indexOf("scholar?scilib=") >= 0) {
          url = "https://" + host + "/scholar?scila=" + encodeURIComponent(cid) + "&output=cite&scirp=1&hl=zh-TW";
        } else {
          url = "https://" + host + "/scholar?q=info:" + encodeURIComponent(cid) + ":scholar.google.com/&output=cite&scirp=0&hl=zh-TW";
        }
        return fetch(url).then(function(r) { return r.text(); }).then(function(html) {
          var doc = new DOMParser().parseFromString(html, "text/html");
          var rows = doc.querySelectorAll("tr");
          for (var i = 0; i < rows.length; i = i + 1) {
            var th = rows[i].querySelector("th.gs_cith");
            if (th) {
              var label = th.textContent.trim();
              if (label === "MLA" || label === "APA") {
                var italic = rows[i].querySelector("td .gs_citr i");
                if (italic) {
                  return italic.textContent.trim();
                }
              }
            }
          }
          return null;
        }).catch(function() { return null; });
      }
    }
    return Promise.resolve(null);
  }

  var dataRetryCount = 0;

  function retryMarker(marker) {
    if (marker && marker.removeAttribute) {
      marker.removeAttribute("data-ljr");
    }
    if (dataRetryCount >= 3) {
      return;
    }
    dataRetryCount = dataRetryCount + 1;
    if (typeof setTimeout === "function") {
      setTimeout(scheduleRun, 1200);
    }
  }

  function lookupRecordLocal(name, mode) {
    return getRankData().then(function(db) {
      var rec;
      if (mode === "venue") {
        rec = resolveRecordFromVenue(db, name);
      } else if (mode === "auto") {
        rec = resolveRecord(db, name) || resolveRecordFromVenue(db, name);
      } else {
        rec = resolveRecord(db, name);
      }
      return rec || null;
    });
  }

  function sendLookup(items) {
    var request = browser.runtime.sendMessage({ action: "lookup", items: items });
    if (typeof setTimeout !== "function") {
      return request;
    }
    return new Promise(function(resolve, reject) {
      var timer = setTimeout(function() {
        reject(new Error("background lookup timeout"));
      }, 5000);
      request.then(function(value) {
        clearTimeout(timer);
        resolve(value);
      }, function(error) {
        clearTimeout(timer);
        reject(error);
      });
    });
  }

  function lookupRecord(name, mode) {
    if (browser.runtime && typeof browser.runtime.sendMessage === "function") {
      return sendLookup([{ name: name, mode: mode || "exact" }]).then(function(response) {
        if (!response || response.ok !== true || !Array.isArray(response.results) || !response.results[0]) {
          throw new Error("background lookup failed");
        }
        dataRetryCount = 0;
        return response.results[0].record || null;
      }).catch(function(err) {
        log("[LJR] background lookup unavailable; falling back to local data", err);
        return lookupRecordLocal(name, mode);
      });
    }
    return lookupRecordLocal(name, mode);
  }

  function lookupAndRender(item, name, anchor, options) {
    if (!name) {
      return;
    }
    lookupRecord(name, "exact").then(function(rec) {
      log("[LJR] match", name, rec ? Object.keys(rec) : null);
      if (rec) {
        dataRetryCount = 0;
        addBadges(anchor, name, rec, options);
        return;
      }
      if (isGoogleScholar() && name.indexOf("\u2026") >= 0) {
        return getCitationJournalName(item).then(function(fullName) {
          if (!fullName) {
            return;
          }
          log("[LJR] citation full", fullName);
          return lookupRecord(fullName, "exact").then(function(fullRec) {
            log("[LJR] citation match", fullName, fullRec ? Object.keys(fullRec) : null);
            if (fullRec) {
              dataRetryCount = 0;
              addBadges(anchor, fullName, fullRec, options);
            }
          });
        });
      }
    }).catch(function(err) {
      log("[LJR] lookup error", err);
      retryMarker(item);
    });
  }

  function lookupVenueAndRender(item, venueText, anchor, options) {
    if (!venueText) {
      return;
    }
    lookupRecord(venueText, "venue").then(function(rec) {
      log("[LJR] venue match", venueText, rec ? Object.keys(rec) : null);
      if (rec) {
        dataRetryCount = 0;
        addBadges(anchor, venueText, rec, options);
      }
    }).catch(function(err) {
      log("[LJR] venue lookup error", err);
      retryMarker(item);
    });
  }

  function processPubMed() {
    var items = queryAll(document, ["article.full-docsum", "article.docsum-content"]);
    for (var i = 0; i < items.length; i = i + 1) {
      var item = items[i];
      if (item.getAttribute("data-ljr") === "1") {
        continue;
      }
      var citations = queryAll(item, [".full-journal-citation", ".docsum-journal-citation"]);
      var cit = citations.length ? citations[0] : null;
      if (cit) {
        var name = extractPubMed(cit.textContent);
        if (name) {
          item.setAttribute("data-ljr", "1");
          lookupAndRender(item, name, cit);
        }
      }
    }
    var detail = queryAll(document, ["#full-view-journal-trigger", ".journal-actions-trigger"])[0];
    if (detail) {
      if (detail.getAttribute("data-ljr") === "1") {
        return;
      }
      var dname = detail.textContent.trim();
      if (dname) {
        detail.setAttribute("data-ljr", "1");
        lookupAndRender(detail, dname, detail);
      }
    }
  }

  function processGoogleScholar() {
    var items = document.querySelectorAll(".gs_ri");
    for (var i = 0; i < items.length; i = i + 1) {
      var item = items[i];
      if (item.getAttribute("data-ljr") === "1") {
        continue;
      }
      var meta = item.querySelector(".gs_a");
      if (meta) {
        var name = extractGoogleScholar(meta.textContent);
        log("[LJR] candidate", name);
        if (name) {
          item.setAttribute("data-ljr", "1");
          lookupAndRender(item, name, meta, { placement: "inside" });
        }
      }
    }
  }

  function extractVenueText(venueDiv) {
    if (!venueDiv) {
      return "";
    }
    var clone = venueDiv.cloneNode(true);
    var oph = clone.querySelector(".gs_oph");
    if (oph) {
      oph.remove();
    }
    return clone.textContent.trim();
  }

  function processScholarProfile() {
    var rows = document.querySelectorAll("tr.gsc_a_tr");
    for (var i = 0; i < rows.length; i = i + 1) {
      var row = rows[i];
      if (row.getAttribute("data-ljr") === "1") {
        continue;
      }
      var gray = row.querySelectorAll(".gs_gray");
      var venue = gray.length > 1 ? gray[1] : null;
      var venueText = extractVenueText(venue);
      log("[LJR] profile venue", venueText);
      if (venueText) {
        row.setAttribute("data-ljr", "1");
        lookupVenueAndRender(row, venueText, venue, { placement: "inside" });
      }
    }
  }

  var PUBLISHERS = [
    { id: "sciencedirect", match: function() { return hostIs(location.hostname, "sciencedirect.com") && location.pathname.indexOf("/article/") >= 0; }, journalSelectors: ["a.publication-title", ".publication-title a", ".publication-title"], titleSelectors: ["h1.article-title", ".article-title", "h1.title", "#screen-reader-main-title"] },
    { id: "springer", match: function() { return hostIs(location.hostname, "link.springer.com") && location.pathname.indexOf("/article/") >= 0; }, journalSelectors: ["a[data-test='journal-title']", "[data-test='journal-title']", "a.c-article-header__journal", "a.c-breadcrumbs__link[href^='/journal/']"], titleSelectors: ["h1.c-article-title", ".c-article-title", "h1[data-test='article-title']"] },
    { id: "wiley", match: function() { return hostIs(location.hostname, "onlinelibrary.wiley.com") && location.pathname.indexOf("/doi/") >= 0; }, journalSelectors: ["#journal-banner-text a", "div.journal-banner-text a"], titleSelectors: ["h1.citation__title"] },
    { id: "tandfonline", match: function() { return hostIs(location.hostname, "tandfonline.com") && location.pathname.indexOf("/doi/") >= 0; }, journalSelectors: ["span.journal-heading", "a.bc-click[href^='/journals/']"], titleSelectors: ["div.literatumPublicationHeader h1", "h1.article-title", "h1.entry-title", "h1.title"] },
    { id: "sagepub", match: function() { return hostIs(location.hostname, "journals.sagepub.com") && location.pathname.indexOf("/doi/") >= 0; }, journalSelectors: ["a.journal-title", "a.journal-logo", ".journal-logo a", "a[href*='/journal/']"], titleSelectors: ["article header h1", "h1.article-title", "h1.entry-title", ".article-title"] },
    { id: "nature", match: function() { return hostIs(location.hostname, "nature.com") && location.pathname.indexOf("/articles/") >= 0; }, journalSelectors: ["a[data-test='journal-link']", "[data-test='journal-name']", "a[data-test='journal-name']", "a.c-article-header__journal"], titleSelectors: ["h1.c-article-title", "h1[data-test='article-title']", "h1#article-title"] },
    { id: "oup", match: function() { return hostIs(location.hostname, "academic.oup.com") && (location.pathname.indexOf("/article/") >= 0 || location.pathname.indexOf("/article-abstract/") >= 0); }, journalFromPath: true, journalSelectors: ["a.journal-title", ".journal-title", "a[href*='/issue/']"], titleSelectors: ["h1.at-articleTitle", "h1.article-title-main", "h1.article-title", "h1.title"] },
    { id: "ieee", match: function() { return hostIs(location.hostname, "ieeexplore.ieee.org") && location.pathname.indexOf("/document/") >= 0; }, journalSelectors: [".doc-abstract-pubname a", "a.stats-document-abstract-publishedIn", ".stats-document-abstract-publishedIn a"], titleSelectors: ["h1.document-title", ".document-title"] },
    { id: "acm", match: function() { return hostIs(location.hostname, "dl.acm.org") && location.pathname.indexOf("/doi/") >= 0; }, journalSelectors: ["a.article__tocHeading[href*='/journal/']", "div.issue-item__detail a", ".citation__journal a", "a[href*='/journal/']"], titleSelectors: ["h1[property='name']", "h1.citation__title", "h1.article-title"] }
  ];

  function hasTextOrAlt(el) {
    if (!el) {
      return false;
    }
    if ((el.textContent || "").replace(/\s+/g, " ").trim()) {
      return true;
    }
    var img = el.querySelector ? el.querySelector("img[alt]") : null;
    return Boolean(img && (img.getAttribute("alt") || "").trim());
  }

  function queryAll(root, selectors) {
    var out = [];
    if (!root || !selectors) {
      return out;
    }
    for (var i = 0; i < selectors.length; i = i + 1) {
      var nodes = root.querySelectorAll(selectors[i]);
      for (var j = 0; j < nodes.length; j = j + 1) {
        if (out.indexOf(nodes[j]) < 0) {
          out.push(nodes[j]);
        }
      }
    }
    return out;
  }

  function findSelector(selectors) {
    if (!selectors) {
      return null;
    }
    for (var i = 0; i < selectors.length; i = i + 1) {
      var cand = document.querySelector(selectors[i]);
      if (cand && hasTextOrAlt(cand)) {
        return cand;
      }
    }
    return null;
  }

  function findPublisherJournal(ad) {
    if (ad.journalFromPath) {
      var pathParts = location.pathname.split("/").filter(function(part) { return part; });
      var journalPath = pathParts.length ? "/" + pathParts[0] : "";
      if (journalPath) {
        var links = document.querySelectorAll("a[href]");
        for (var i = 0; i < links.length; i = i + 1) {
          if (links[i].getAttribute("href") === journalPath && hasTextOrAlt(links[i])) {
            return links[i];
          }
        }
      }
    }
    return findSelector(ad.journalSelectors);
  }

  function processPublisherElement(ad, journalEl, titleEl) {
    if (titleEl.getAttribute("data-ljr") === "1") {
      return;
    }
    var name = (journalEl.textContent || "").replace(/\s+/g, " ").trim();
    if (!name) {
      var journalImage = journalEl.querySelector("img[alt]");
      name = journalImage ? (journalImage.getAttribute("alt") || "").replace(/\s+/g, " ").trim() : "";
    }
    if (!name) {
      return;
    }
    titleEl.setAttribute("data-ljr", "1");
    log("[LJR] publisher " + ad.id + " candidate", name);
    lookupRecord(name, "auto").then(function(rec) {
      log("[LJR] publisher " + ad.id, name, rec ? "HIT" : "miss");
      if (rec) {
        dataRetryCount = 0;
        addBadges(titleEl, name, rec, { placement: "after", extraClass: "ljr-publisher-row" });
      }
    }).catch(function(err) {
      log("[LJR] publisher lookup error", err);
      retryMarker(titleEl);
    });
  }

  function runPublisherAdapter(ad) {
    var journalEl = findPublisherJournal(ad);
    var titleEl = findSelector(ad.titleSelectors);
    if (!journalEl || !titleEl) {
      return;
    }
    processPublisherElement(ad, journalEl, titleEl);
  }

  function runPublishers() {
    for (var i = 0; i < PUBLISHERS.length; i = i + 1) {
      if (PUBLISHERS[i].match()) {
        runPublisherAdapter(PUBLISHERS[i]);
        return;
      }
    }
  }

  function run() {
    log("[LJR] run on", location.hostname);
    log("[LJR] gs_ri", document.querySelectorAll(".gs_ri").length);
    log("[LJR] gs_a", document.querySelectorAll(".gs_a").length);
    log("[LJR] gsc_a_tr", document.querySelectorAll("tr.gsc_a_tr").length);
    if (isPubMed()) {
      processPubMed();
    } else if (isScholarProfile()) {
      processScholarProfile();
    } else if (isGoogleScholar()) {
      processGoogleScholar();
    } else {
      runPublishers();
    }
    log("[LJR] badges after run", document.querySelectorAll(".ljr-badge").length);
  }

  var RESCAN_DELAY_MS = 300;
  var rescanTimer = null;

  // 页面持续变动时把重扫合并成每 300ms 一次，避免每个 DOM 变更都全量重扫一遍。
  function scheduleRun() {
    if (typeof setTimeout !== "function") {
      run();
      return;
    }
    if (rescanTimer !== null) {
      return;
    }
    rescanTimer = setTimeout(function() {
      rescanTimer = null;
      run();
    }, RESCAN_DELAY_MS);
  }

  function isSupportedPage() {
    if (isPubMed() || isGoogleScholar()) {
      return true;
    }
    for (var i = 0; i < PUBLISHERS.length; i = i + 1) {
      if (PUBLISHERS[i].match()) {
        return true;
      }
    }
    return false;
  }

  function start() {
    watchSettings();
    run();
    new MutationObserver(scheduleRun).observe(document.body, { childList: true, subtree: true });
  }

  // 不在无关网页上挂 MutationObserver；扩展仍注入所有网页，但 Supported 页面之外只做一次轻量判断。
  if (isSupportedPage()) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start);
    } else {
      start();
    }
  }
})();
