// Renders a 3D game scene frame-by-frame in headless Chrome (WebGL via SwiftShader, no GPU needed) and pipes the
// frames into ffmpeg. Usage: node render.mjs <game> <outDir> <seed> [seconds]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [game = "test", outDir = "out", seed = "1", secs = "8"] = process.argv.slice(2);
const W = 1080, H = 1920, FPS = 30;
fs.mkdirSync(outDir, { recursive: true });

const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".glb": "model/gltf-binary",
  ".png": "image/png", ".json": "application/json", ".ttf": "font/ttf", ".ogg": "audio/ogg" };
const server = http.createServer((req, res) => {
  const p = path.join(HERE, decodeURIComponent(req.url.split("?")[0]));
  if (!p.startsWith(HERE) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;

const chrome = process.env.CHROME || ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome",
  "/usr/bin/chromium-browser"].find((p) => fs.existsSync(p));
const browser = await puppeteer.launch({ executablePath: chrome, headless: "new",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox",
         `--window-size=${W},${H}`] });
const page = await browser.newPage();
page.on("console", (m) => console.log("[page]", m.text()));
page.on("pageerror", (e) => console.log("[page error]", e.message));
await page.setViewport({ width: W, height: H });
const SIM = process.env.SIM === "1";
await page.goto(`http://localhost:${port}/game.html?game=${game}&seed=${seed}&sim=${SIM ? 1 : 0}`);
await page.waitForFunction("window.ready === true", { timeout: 120000 });

const ff = spawn(process.env.FFMPEG || "ffmpeg", ["-y", "-v", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate",
  String(FPS), "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
  path.join(outDir, "video.noaudio.mp4")], { stdio: ["pipe", "inherit", "inherit"] });
const t0 = Date.now();
const maxFrames = Math.round(Number(secs) * FPS);
let n = 0;
for (; n < maxFrames; n++) {
  const r = await page.evaluate((i) => window.renderFrame(i), n);
  if (SIM) { if (r.done) { n++; break; } continue; }
  const buf = Buffer.from(r.jpg.split(",")[1], "base64");
  if (!ff.stdin.write(buf)) await new Promise((res) => ff.stdin.once("drain", res));
  if (r.done) { n++; break; }
}
ff.stdin.end();
await new Promise((r) => ff.on("close", r));
const info = await page.evaluate(() => window.gameInfo ? window.gameInfo() : {});
fs.writeFileSync(path.join(outDir, "events.json"), JSON.stringify(info));
console.log(JSON.stringify({ frames: n, ms_per_frame: Math.round((Date.now() - t0) / n) }));
await browser.close();
server.close();
