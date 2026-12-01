/* X99 - local encryption helpers (Web Crypto).
 * - Saved playlist passwords: AES-256-GCM with a NON-EXTRACTABLE key kept in IndexedDB. Stored as "enc:<base64(iv|ciphertext)>".
 * - Backups: PBKDF2-SHA256 (250k iterations) -> AES-256-GCM, JSON envelope {app, v:2, salt, iv, ct}.
 * If Web Crypto or IndexedDB is unavailable, ok is false and the app falls back to plain storage. */
(function () {
  "use strict";
  var ok = !!(window.crypto && crypto.subtle && window.indexedDB && window.TextEncoder);
  var enc = ok ? new TextEncoder() : null, dec = ok ? new TextDecoder() : null;

  function b64e(buf) { var b = new Uint8Array(buf), s = "", i; for (i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); }
  function b64d(str) { var s = atob(str), b = new Uint8Array(s.length), i; for (i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }

  function open() {
    return new Promise(function (res, rej) {
      var q = indexedDB.open("x99crypto", 1);
      q.onupgradeneeded = function () { q.result.createObjectStore("k"); };
      q.onsuccess = function () { res(q.result); };
      q.onerror = function () { rej(q.error); };
    });
  }
  function req(db, mode, fn) {
    return new Promise(function (res, rej) { var r = fn(db.transaction("k", mode).objectStore("k")); r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; });
  }
  var keyP = null;
  function getKey() {
    if (keyP) return keyP;
    keyP = open().then(function (db) {
      return req(db, "readonly", function (s) { return s.get("aes"); }).then(function (k) {
        if (k) return k;
        return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]).then(function (nk) {
          return req(db, "readwrite", function (s) { return s.put(nk, "aes"); }).then(function () { return nk; });
        });
      });
    }).catch(function (e) { keyP = null; throw e; });
    return keyP;
  }
  function seal(key, text) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, enc.encode(text)).then(function (ct) { return { iv: iv, ct: new Uint8Array(ct) }; });
  }

  function encrypt(text) {
    if (!ok) return Promise.reject(new Error("nocrypto"));
    return getKey().then(function (k) { return seal(k, String(text)); }).then(function (r) {
      var all = new Uint8Array(r.iv.length + r.ct.length); all.set(r.iv, 0); all.set(r.ct, r.iv.length);
      return "enc:" + b64e(all);
    });
  }
  function decrypt(s) {
    if (!ok) return Promise.reject(new Error("nocrypto"));
    var all = b64d(String(s).replace(/^enc:/, ""));
    return getKey().then(function (k) { return crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, k, all.slice(12)); }).then(function (pt) { return dec.decode(pt); });
  }

  var ITER = 250000;
  function derive(pw, salt, iter) {
    return crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveKey"]).then(function (base) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }
  function encryptBackup(obj, pw) {
    if (!ok) return Promise.reject(new Error("nocrypto"));
    var salt = crypto.getRandomValues(new Uint8Array(16));
    return derive(pw, salt, ITER).then(function (k) { return seal(k, JSON.stringify(obj)); }).then(function (r) {
      return JSON.stringify({ app: "xtream99", v: 2, kdf: "PBKDF2-SHA256", it: ITER, salt: b64e(salt), iv: b64e(r.iv), ct: b64e(r.ct) });
    });
  }
  function decryptBackup(env, pw) {
    if (!ok) return Promise.reject(new Error("nocrypto"));
    var it = Math.min(Math.max(+env.it || ITER, 1000), 2000000);
    return derive(pw, b64d(env.salt), it).then(function (k) {
      return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64d(env.iv) }, k, b64d(env.ct));
    }).then(function (pt) { return JSON.parse(dec.decode(pt)); });
  }
  function ready() { return ok ? getKey().then(function () { return true; }, function () { return false; }) : Promise.resolve(false); }

  window.X99Crypto = { ok: ok, ready: ready, encrypt: encrypt, decrypt: decrypt, encryptBackup: encryptBackup, decryptBackup: decryptBackup };
})();
