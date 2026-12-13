// Frame timing for the overlay: frames per second, and how long our own code
// (simulation + issuing draw calls) took per frame, averaged over half a second.
export class PerfMeter {
  fps = 0;
  cpuMs = 0;
  private frames = 0;
  private cpuTotal = 0;
  private windowStart = performance.now();
  private frameStart = 0;

  begin() {
    this.frameStart = performance.now();
  }

  end() {
    const now = performance.now();
    this.cpuTotal += now - this.frameStart;
    this.frames++;
    if (now - this.windowStart >= 500) {
      this.fps = (this.frames * 1000) / (now - this.windowStart);
      this.cpuMs = this.cpuTotal / this.frames;
      this.frames = 0;
      this.cpuTotal = 0;
      this.windowStart = now;
    }
  }
}
