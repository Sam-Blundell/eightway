// Camera positions in the URL, so a view can be shared, bookmarked or screenshotted:
//   ?x=40&y=6&z=70&yaw=0&pitch=-10   (yaw and pitch in degrees)
import type { View } from "./fly-camera.ts";

const deg = (r: number) => Math.round((r * 180) / Math.PI);
const rad = (d: number) => (d * Math.PI) / 180;

export function readView(search: string, fallback: View): View {
  const q = new URLSearchParams(search);
  const n = (k: string) => (q.has(k) ? Number(q.get(k)) : Number.NaN);
  const pick = (v: number, d: number) => (Number.isFinite(v) ? v : d);
  return {
    x: pick(n("x"), fallback.x),
    y: pick(n("y"), fallback.y),
    z: pick(n("z"), fallback.z),
    yaw: Number.isFinite(n("yaw")) ? rad(n("yaw")) : fallback.yaw,
    pitch: Number.isFinite(n("pitch")) ? rad(n("pitch")) : fallback.pitch,
  };
}

/** The current URL with the view written into it; other parameters are kept. */
export function viewLink(view: View, href = location.href): string {
  const url = new URL(href);
  url.searchParams.set("x", view.x.toFixed(1));
  url.searchParams.set("y", view.y.toFixed(1));
  url.searchParams.set("z", view.z.toFixed(1));
  url.searchParams.set("yaw", String(deg(view.yaw)));
  url.searchParams.set("pitch", String(deg(view.pitch)));
  return url.toString();
}
