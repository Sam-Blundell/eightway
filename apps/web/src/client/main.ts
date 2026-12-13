// Client entry. Empty until the engine is ported (checkpoint 1).
const canvas = document.getElementById("game") as HTMLCanvasElement;
const g = canvas.getContext("2d");
if (g) {
  canvas.width = 320;
  canvas.height = 180;
  g.fillStyle = "#f2ead8";
  g.fillText("eightway", 136, 92);
}
