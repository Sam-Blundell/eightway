// Screenshots of the game from given viewpoints, using a local Chrome.
//
//   bun scripts/shot.ts                                  default views of http://localhost:5173
//   bun scripts/shot.ts --url https://eightway-dev.samcalblundell.workers.dev
//   bun scripts/shot.ts --view "hill:40,14,90,0,-15" --view "top:48,60,48,0,-89"
//   bun scripts/shot.ts --out shots --size 960x540
//
// A view is name:x,y,z,yaw,pitch with yaw and pitch in degrees (same as the URL parameters),
// optionally followed by extra URL parameters, e.g. "top:48,45,48,0,-89?fog=0".
// Chrome is found automatically on macOS and Linux; set CHROME_PATH to override.
import { existsSync, mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";

const args = process.argv.slice(2);
const opt = (k: string, d: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const all = (k: string) => args.flatMap((a, i) => (a === k ? [args[i + 1]] : []));

const base = opt("--url", "http://localhost:5173");
const out = opt("--out", "shots");
const [w, h] = opt("--size", "960x540").split("x").map(Number);
const views = all("--view").length
  ? all("--view")
  : [
      "overview:72,16,152,0,-14",
      "cliff:24,9,50,0,-12",
      "terraces:72,10,50,0,-14",
      "crater:120,10,46,0,-20",
      "ridge:24,8,96,0,-12",
      "rough:72,8,94,0,-14",
      "channel:120,12,92,0,-30",
      "diagonals:24,16,136,0,-40",
      "small:72,10,134,0,-35",
      "spike:120,10,140,0,-22",
      "top:72,60,72,0,-89?fog=0",
    ];

const chrome =
  process.env.CHROME_PATH ??
  ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(
    existsSync,
  );
if (!chrome) throw new Error("Chrome not found; set CHROME_PATH");

mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  // Software WebGL, so it works on machines without a GPU too.
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage();
await page.setViewport({ width: w, height: h });
page.on("pageerror", (e) => console.error("page error:", e instanceof Error ? e.message : e));

for (const spec of views) {
  const [name, rest] = spec.split(":");
  const [nums, extra = ""] = rest.split("?");
  const [x, y, z, yaw, pitch] = nums.split(",");
  const url = new URL(base);
  for (const [k, v] of Object.entries({ x, y, z, yaw, pitch })) url.searchParams.set(k, v);
  for (const [k, v] of new URLSearchParams(extra)) url.searchParams.set(k, v);
  await page.goto(url.toString(), { waitUntil: "load" });
  await page.waitForFunction(() => (window as { eightway?: { ready?: boolean } }).eightway?.ready, { timeout: 20000 });
  await new Promise((r) => setTimeout(r, 1200)); // let a few frames render and the HUD settle
  const file = `${out}/${name}.png`;
  await page.screenshot({ path: file });
  console.log(file);
}
await browser.close();
