// Run from a fresh owner-only checkout after restoring the encrypted rehearsal.
// The CSV is input only. No shared output contains the organizer file or a key in plaintext.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, extname, relative, isAbsolute } from "node:path";
import { randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { ballots } from "../private/broadcast.js";
import { standings } from "../private/standings.js";
import { openFilm } from "../public/film/package.js";
import { chunks, nameOf, context, unpack } from "../public/screen/package.js";

const [csv, destination] = process.argv.slice(2);
if (!csv || !destination)
  throw Error(
    "Usage: node ceremony/build-show.mjs INPUT.csv OUTSIDE-REPO/key.mogg",
  );
const rel = relative(process.cwd(), resolve(destination));
if (!isAbsolute(rel) && !/^\.\.[/\\]/.test(rel))
  throw Error("Store the key outside this checkout.");
const catalog = JSON.parse(await readFile("public/awards.json", "utf8"));
const tally = ballots(await readFile(csv, "utf8"), catalog);
const report = standings(catalog, tally);
const roster = catalog.map((a) => [
  a.id,
  a.title,
  a.items.map((i) => [i.id, i.name]),
]);
const types = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
  ".webp": "image/webp",
  ".mogg": "application/octet-stream",
};
const names = [
  "show.js",
  "broadcast.js",
  "standings.js",
  "scissors.js",
  "liquid.js",
  "gems.css",
  "show.css",
  "film-ticket.mogg",
  "lina-iq.mp4",
  "holiday.webp",
  ...["ride", "wrapped", "ignition", "drum", "glint", "intro", "winter"].map(
    (n) => n + ".mp3",
  ),
  ...Array.from({ length: 4 }, (_, i) => "reel" + i + ".webp"),
  ...Array.from({ length: 8 }, (_, i) => "trip" + i + ".webp"),
];
const files = new Map();
for (const name of names) files.set(name, await readFile("private/" + name));
await openFilm(files.get("film-ticket.mogg"), (name) =>
  readFile("public/film/" + name),
);
files.set("snapshot.json", Buffer.from(JSON.stringify({ roster, tally })));
const manifest = Buffer.from(
  JSON.stringify(
    [...files].map(([name, data]) => [
      name,
      types[extname(name)] ?? "application/json",
      data.length,
    ]),
  ),
);
const length = Buffer.alloc(4);
length.writeUInt32BE(manifest.length);
const zipped = gzipSync(Buffer.concat([length, manifest, ...files.values()]), {
  level: 2,
});
const raw = randomBytes(32);
const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
  "encrypt",
]);
const size = Math.ceil(zipped.length / chunks);
assert(size < 23 * 1024 * 1024);
const sealed = new Map();
for (let i = 0; i < chunks; i++) {
  const iv = randomBytes(12);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: context(i) },
    key,
    zipped.subarray(i * size, (i + 1) * size),
  );
  sealed.set(nameOf(i), Buffer.concat([iv, Buffer.from(ciphertext)]));
}
const checked = await unpack(raw, (n) => sealed.get(n));
assert.equal(checked.size, files.size);
for (const [name, b] of files)
  assert(b.equals(Buffer.from(await checked.get(name).arrayBuffer())));
await assert.rejects(unpack(randomBytes(32), (n) => sealed.get(n)));
await assert.rejects(unpack(raw, () => sealed.get(nameOf(1))));
await writeFile(destination, raw, { flag: "wx", mode: 0o600 });
await mkdir("public/screen", { recursive: true });
for (const [name, data] of sealed)
  await writeFile("public/screen/" + name, data);
console.log("Screening verified", {
  categories: report.groups.length,
  files: files.size,
  bytes: zipped.length,
});
