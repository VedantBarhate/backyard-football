import type { Page, Request } from '@playwright/test';

interface Metrics {
  fps: number;
  p95FrameMs: number;
  hostTicksPerSecond: number;
  snapshotHz: number;
  inputHz: number;
  dataChannelBytesPerSecond: number;
  peakQueuedBytes: number;
}

interface MeasurementPage extends Window {
  footballMetrics?: { start(): void; stop(): Metrics };
}

export async function installPeerMetrics(page: Page) {
  await page.addInitScript(() => {
    const originalSend = RTCDataChannel.prototype.send;
    const decoder = new TextDecoder();
    let running = false;
    let started = 0;
    let lastFrame = 0;
    let bytes = 0;
    let snapshots = 0;
    let inputs = 0;
    let peak = 0;
    let firstTick: { tick: number; at: number } | undefined;
    let lastTick: typeof firstTick;
    let frames: number[] = [];
    let animation = 0;

    RTCDataChannel.prototype.send = function (data: string | ArrayBuffer | ArrayBufferView | Blob) {
      Reflect.apply(originalSend, this, [data]);
      if (!running) return;
      const view = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        : data instanceof ArrayBuffer ? new Uint8Array(data) : null;
      if (!view) return;
      bytes += view.byteLength;
      peak = Math.max(peak, this.bufferedAmount);
      // The pinned SDK prefixes JSON with one tag byte. This is only used by the test observer.
      if (view[0] !== 2) return;
      const packet = JSON.parse(decoder.decode(view.subarray(1))) as { t?: string; tick?: number };
      if (packet.t === 'input') inputs += 1;
      if (packet.t === 'state' && typeof packet.tick === 'number') {
        snapshots += 1;
        lastTick = { tick: packet.tick, at: performance.now() };
        firstTick ??= lastTick;
      }
    };

    function frame(now: number) {
      if (lastFrame) frames.push(now - lastFrame);
      lastFrame = now;
      animation = requestAnimationFrame(frame);
    }

    (window as MeasurementPage).footballMetrics = {
      start() {
        running = true;
        started = performance.now();
        lastFrame = 0;
        bytes = snapshots = inputs = peak = 0;
        frames = [];
        firstTick = lastTick = undefined;
        animation = requestAnimationFrame(frame);
      },
      stop() {
        running = false;
        cancelAnimationFrame(animation);
        const seconds = (performance.now() - started) / 1000;
        const sorted = [...frames].sort((a, b) => a - b);
        const round = (value: number) => Math.round(value * 10) / 10;
        return {
          fps: round(frames.length / seconds),
          p95FrameMs: round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
          hostTicksPerSecond: firstTick && lastTick && lastTick.at > firstTick.at
            ? round((lastTick.tick - firstTick.tick) * 1000 / (lastTick.at - firstTick.at)) : 0,
          snapshotHz: round(snapshots / seconds),
          inputHz: round(inputs / seconds),
          dataChannelBytesPerSecond: round(bytes / seconds),
          peakQueuedBytes: peak,
        };
      },
    };
  });
}

export async function measurePeers(host: Page, guest: Page) {
  const roomsActions: string[] = [];
  const listeners = [host, guest].map((page) => {
    const observe = (request: Request) => {
      if (new URL(request.url()).pathname === '/api/rooms') roomsActions.push(request.postDataJSON()?.action ?? 'unknown');
    };
    page.on('request', observe);
    return () => page.off('request', observe);
  });
  try {
    await Promise.all([host, guest].map((page) => page.evaluate(() => (window as MeasurementPage).footballMetrics!.start())));
    await host.waitForTimeout(4200);
    const [hostStats, guestStats] = await Promise.all([host, guest].map((page) => page.evaluate(() => (window as MeasurementPage).footballMetrics!.stop())));
    const [hostPing, guestPing] = await Promise.all([host, guest].map((page) => page.getByLabel('Round-trip time').innerText()));
    const [hostPath, guestPath] = await Promise.all([host, guest].map((page) => page.getByLabel('Connection path').innerText()));
    return { host: { ...hostStats, ping: hostPing, path: hostPath }, guest: { ...guestStats, ping: guestPing, path: guestPath }, roomsActions };
  } finally {
    for (const remove of listeners) remove();
  }
}
