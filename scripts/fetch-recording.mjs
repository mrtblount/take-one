// Fetches the audio of council meetings from the cities' public player, and hands each file to
// scripts/bring-recording.mjs.
//
//   node scripts/fetch-recording.mjs <meetingKey> [<meetingKey> ...]      e.g. denver-13100
//
// The video host's robots.txt asks programs to stay out, and its media server turns away anything that does not
// say it is a browser. These are public meetings of public bodies, and the project's owner decided on 2026-12-27
// that Take One fetches them all the same ("just grab them... it's on me"). So this says it is a browser. It goes
// gently: one file at a time, one copy, a pause between meetings. What it reads of a meeting is its agenda file
// (the id of the recording); it never opens a clerk's record of votes.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const keys = process.argv.slice(2);
if (!keys.length) {
  console.error("usage: node scripts/fetch-recording.mjs <meetingKey> [<meetingKey> ...]");
  process.exit(2);
}
const brought = resolve(root, "data/media/brought");
mkdirSync(brought, { recursive: true });
const log = (line) => {
  const stamped = `${new Date().toISOString()} ${line}`;
  console.log(stamped);
  appendFileSync(resolve(root, "data/media/fetch-recordings.log"), stamped + "\n");
};
const curl = (list) => execFileSync("curl", ["-sS", "-L", "-A", UA, "-H", "Accept-Language: en-US,en;q=0.9", ...list], { maxBuffer: 64 * 1024 * 1024, timeout: 3_600_000 });
const sleep = (ms) => new Promise((go) => setTimeout(go, ms));

for (const key of keys) {
  try {
    const agendaPath = [`data/agenda/${key}.json`, `eval/agenda/${key}.json`].map((path) => resolve(root, path)).find((path) => existsSync(path));
    if (!agendaPath) throw new Error("no agenda file");
    const agenda = JSON.parse(readFileSync(agendaPath, "utf8"));
    const eventId = key.slice(key.lastIndexOf("-") + 1);
    if (existsSync(resolve(root, `data/media/${key}.mp3`))) {
      log(`${key}: already here`);
      continue;
    }
    if (!agenda.mediaId) throw new Error("the agenda names no recording");
    const playerUrl = `https://${agenda.client}.granicus.com/player/clip/${agenda.mediaId}`;
    const page = curl([playerUrl]).toString();
    // The page names the recording's file (as a stream, and for some cities as an mp3 and mp4 too). The sound
    // alone is kept beside it under the same name; where it is not, the video is taken and its sound cut out.
    const named = new RegExp(`${agenda.client}_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`).exec(page);
    if (!named) throw new Error(`the player page names no recording file (${playerUrl})`);
    let media = `https://archive-video.granicus.com/${agenda.client}/${named[0]}.mp3`;
    let head = curl(["-I", "-e", playerUrl, media]).toString();
    if (!/^HTTP\/[\d.]+ 200/m.test(head) || !/content-type:\s*audio/i.test(head)) {
      media = media.replace(/\.mp3$/, ".mp4");
      head = curl(["-I", "-e", playerUrl, media]).toString();
      if (!/^HTTP\/[\d.]+ 200/m.test(head)) throw new Error(`neither the mp3 nor the mp4 can be had (${named[0]})`);
    }
    const file = resolve(brought, `${key}${media.slice(media.lastIndexOf("."))}`);
    const size = Number(/content-length:\s*(\d+)/i.exec(head)?.[1] ?? 0);
    log(`${key}: ${media} (${(size / 1e6).toFixed(0)} MB)`);
    curl(["-e", playerUrl, "--retry", "3", "-C", "-", "-o", file, media]);
    const got = statSync(file).size;
    if (size && got !== size) throw new Error(`got ${got} bytes of ${size}`);
    execFileSync("node", ["scripts/bring-recording.mjs", agenda.client, eventId, file], { cwd: root, stdio: "inherit", timeout: 1_800_000 });
    const seconds = JSON.parse(readFileSync(resolve(root, `data/media/${key}.source.json`), "utf8")).seconds;
    log(`${key}: brought, ${(seconds / 60).toFixed(0)} minutes of sound`);
  } catch (error) {
    log(`${key}: FAILED: ${error.message}`);
  }
  await sleep(2500);
}
