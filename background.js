if(typeof browser=="undefined"&&typeof chrome!=="undefined"&&chrome.runtime){var browser=chrome}

let rankDataPromise = null;
let rankMeta = { dataVersion: "" };

function normalizeDataPack(raw) {
  if (raw && typeof raw === "object" && Array.isArray(raw) === false && raw.records && typeof raw.records === "object" && (raw.format === "si-journal-rank" || raw.schemaVersion || raw.dataVersion || typeof raw.recordCount === "number")) {
    rankMeta = { dataVersion: raw.dataVersion || "" };
    return raw.records;
  }
  rankMeta = { dataVersion: "" };
  return raw && typeof raw === "object" ? raw : {};
}

function getRankData() {
  if (rankDataPromise === null) {
    var dataUrl = browser.runtime.getURL("data/rank-data.json");
    // Chromium reports a missing package file as a network error, Safari may return 404.
    // Never silently substitute the demo for a malformed custom JSON file.
    function demoPack() {
      return fetch(browser.runtime.getURL("data/demo.json"));
    }
    rankDataPromise = fetch(dataUrl).then(function(response) {
      return response.status === 404 ? demoPack() : response;
    }, demoPack).then(function(response) {
      if (response && response.ok === false) {
        throw new Error("HTTP " + response.status);
      }
      return response.json();
    }).then(normalizeDataPack).catch(function(error) {
      rankDataPromise = null;
      throw error;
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

function lookupOne(db, item) {
  var name = item && item.name;
  var mode = item && item.mode;
  // Avoid assigning a fictional rating to an unrelated title with a common prefix.
  if (rankMeta.dataVersion === "demo") {
    return { name: name, record: db[normalize(name)] || null };
  }
  var rec = null;
  if (mode === "venue") {
    rec = resolveRecordFromVenue(db, name);
  } else if (mode === "auto") {
    rec = resolveRecord(db, name) || resolveRecordFromVenue(db, name);
  } else {
    rec = resolveRecord(db, name);
  }
  return { name: name, record: rec || null };
}

// Subjects that occur in the local pack, for the priority lists in the popup.
function listCategories(db) {
  var fields = { jcr: ["ssciCats", "sciCats", "esciCats"], xr: ["xrCats"] };
  var out = {};
  for (var group in fields) {
    var seen = new Set();
    for (var key in db) {
      for (var f = 0; f < fields[group].length; f = f + 1) {
        var cats = db[key][fields[group][f]];
        for (var i = 0; Array.isArray(cats) && i < cats.length; i = i + 1) {
          if (cats[i] && cats[i].category) {
            seen.add(cats[i].category);
          }
        }
      }
    }
    out[group] = Array.from(seen).sort();
  }
  return out;
}

browser.runtime.onMessage.addListener(function(msg, sender, sendResponse) {
  if (!msg || typeof msg.action !== "string") {
    return;
  }
  if (msg.action === "lookup") {
    getRankData().then(function(db) {
      var items = Array.isArray(msg.items) ? msg.items : [];
      var results = [];
      for (var i = 0; i < items.length; i = i + 1) {
        results.push(lookupOne(db, items[i]));
      }
      sendResponse({ ok: true, results: results });
    }).catch(function(err) {
      sendResponse({ ok: false, error: String(err) });
    });
    return true;
  }
  if (msg.action === "categories") {
    getRankData().then(function(db) {
      sendResponse({ ok: true, categories: listCategories(db) });
    }).catch(function(err) {
      sendResponse({ ok: false, error: String(err) });
    });
    return true;
  }
  if (msg.action === "stats") {
    getRankData().then(function(db) {
      sendResponse({
        ok: true,
        count: Object.keys(db).length,
        dataVersion: rankMeta.dataVersion || ""
      });
    }).catch(function(err) {
      sendResponse({ ok: false, error: String(err) });
    });
    return true;
  }
});

// Start loading the pack as soon as the worker wakes so the first page is not left waiting.
try { getRankData().catch(function() {}); } catch (e) {}
