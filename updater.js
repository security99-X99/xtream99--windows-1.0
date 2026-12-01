/* X99 - signed web-layer updates for the desktop (Electron) build.
 * The app downloads version.json, verifies its ECDSA signature with the public key shipped inside the app,
 * downloads the listed files, checks every SHA-256, then swaps the new folder in atomically.
 * A tampered server, a bad signature, a changed file or an older release is rejected and the old version keeps running.
 * Pure Node (no Electron imports) so it can be tested on its own. */
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto");

const NAME_OK = /^[A-Za-z0-9._-]{1,64}$/;
const FORBIDDEN = new Set(["config.js", "main.js", "preload.js", "updater.js", "package.json", "release.json", "release-public.pem", "version.json"]);

function canon(v) {
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
  return JSON.stringify(v);
}
function sha256(buf) { return crypto.createHash("sha256").update(buf).digest("hex"); }
function sign(manifestBody, privatePem) {
  return crypto.sign("sha256", Buffer.from(canon(manifestBody)), { key: privatePem, dsaEncoding: "ieee-p1363" }).toString("base64");
}
function verify(manifest, publicPem) {
  try {
    const body = Object.assign({}, manifest); const sig = body.sig; delete body.sig;
    if (typeof sig !== "string") return false;
    return crypto.verify("sha256", Buffer.from(canon(body)), { key: publicPem, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64"));
  } catch (e) { return false; }
}
function readJson(f) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return null; } }
function release(dir) { const r = readJson(path.join(dir, "release.json")); return r && Number.isFinite(r.seq) ? r : { seq: 0, build: "", version: "0" }; }
function rmrf(p) { fs.rmSync(p, { recursive: true, force: true }); }

/* Which folder to load: the staged update if it is newer than the installed app, otherwise the bundled one. */
function resolveDir(userDir, bundledDir) {
  const staged = path.join(userDir, "webapp");
  if (fs.existsSync(path.join(staged, "index.html"))) {
    if (release(staged).seq > release(bundledDir).seq) return staged;
    rmrf(staged);                       // the installer is newer than the staged files: drop them
  }
  return bundledDir;
}

async function checkAndStage(o) {
  const base = String(o.api || "").replace(/\/+$/, "");
  if (!/^https?:\/\//.test(base)) return { status: "no-server" };
  if (!o.publicKeyPem) return { status: "no-key" };
  const f = o.fetch || fetch;
  const res = await f(base + "/version.json?t=" + Date.now(), { cache: "no-store" });
  if (!res.ok) return { status: "none" };
  const m = await res.json();
  if (!verify(m, o.publicKeyPem)) return { status: "bad-signature" };
  const cur = Math.max(release(o.bundledDir).seq, release(path.join(o.userDir, "webapp")).seq);
  if (!(m.seq > cur)) return { status: "latest", version: m.version };
  if (!Array.isArray(m.files) || !m.files.some(x => x.path === "index.html")) return { status: "bad-manifest" };

  const tmp = path.join(o.userDir, "webapp.tmp");
  rmrf(tmp); fs.mkdirSync(tmp, { recursive: true });
  try {
    for (const file of m.files) {
      if (!file || !NAME_OK.test(file.path || "") || FORBIDDEN.has(file.path)) throw new Error("bad-path");
      const r = await f(base + "/" + file.path + "?b=" + encodeURIComponent(m.build), { cache: "no-store" });
      if (!r.ok) throw new Error("download-failed");
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length !== file.size || sha256(buf) !== file.sha256) throw new Error("hash-mismatch");
      fs.writeFileSync(path.join(tmp, file.path), buf);
    }
    const cfg = path.join(o.bundledDir, "config.js");
    if (fs.existsSync(cfg)) fs.copyFileSync(cfg, path.join(tmp, "config.js"));      // install-specific, never downloaded
    fs.writeFileSync(path.join(tmp, "release.json"), JSON.stringify({ version: m.version, build: m.build, seq: m.seq }));
    const dst = path.join(o.userDir, "webapp"), old = dst + ".old";
    rmrf(old); if (fs.existsSync(dst)) fs.renameSync(dst, old);
    fs.renameSync(tmp, dst); rmrf(old);
  } catch (e) { rmrf(tmp); return { status: "failed", error: e.message }; }
  return { status: "staged", version: m.version, build: m.build, seq: m.seq, dir: path.join(o.userDir, "webapp") };
}

module.exports = { canon, sha256, sign, verify, resolveDir, checkAndStage, release };
