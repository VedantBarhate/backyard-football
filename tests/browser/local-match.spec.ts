import { expect, test, type Locator } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { PLAYER_COLOR } from '../../src/game/pitch';

let server: ViteDevServer;
let origin: string;

test.beforeAll(async () => {
  server = await createServer({
    mode: 'local-match',
    cacheDir: '.tool-cache/vite-local-match-test',
    server: { port: 5174, strictPort: false, hmr: false },
  });
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  if (!url) throw new Error('Missing local-match test server URL');
  origin = new URL(url).origin;
});

test.afterAll(async () => { await server?.close(); });

async function position(pitch: Locator, color: string) {
  return pitch.evaluate((element, hex) => {
    const canvas = element as HTMLCanvasElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not read the pitch canvas');
    const { width, height } = canvas;
    const { data } = ctx.getImageData(0, 0, width, height);
    const [r, g, b] = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
    let count = 0;
    let totalX = 0;
    let totalY = 0;
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        const index = (y * width + x) * 4;
        if (data[index] !== r || data[index + 1] !== g || data[index + 2] !== b) continue;
        totalX += x;
        totalY += y;
        count += 1;
      }
    }
    if (!count) throw new Error(`Could not find player ${hex} on the pitch`);
    return { x: totalX / count / width, y: totalY / count / height, coverage: count };
  }, color);
}

test('two local players can move, score, pause and restart through the game screen', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/rooms') requests.push(request.method());
  });
  const start = new Date('2026-12-05T12:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 1000));
  await page.goto(origin);
  const pitch = page.getByLabel('Football pitch');
  const time = page.getByLabel('Match time');
  const blue = page.getByLabel('Blue score');
  const red = page.getByLabel('Red score');

  await page.getByRole('button', { name: 'Kick off' }).click();
  await expect(time).toHaveText('3:00');
  await page.clock.runFor(3100);
  const firstBlue = await position(pitch, PLAYER_COLOR.blue);
  const firstRed = await position(pitch, PLAYER_COLOR.red);
  await page.keyboard.down('d');
  await page.keyboard.down('ArrowUp');
  await page.clock.runFor(550);
  await page.keyboard.up('d');
  await page.keyboard.up('ArrowUp');
  const movingBlue = await position(pitch, PLAYER_COLOR.blue);
  const movingRed = await position(pitch, PLAYER_COLOR.red);
  expect(movingBlue.x - firstBlue.x).toBeGreaterThan(0.035);
  expect(firstRed.y - movingRed.y).toBeGreaterThan(0.065);

  await page.keyboard.press('Space');
  await page.clock.runFor(1800);
  await expect(blue).toHaveText('1');
  await expect(red).toHaveText('0');
  await expect(page.getByText('Blue scores')).toBeVisible();

  await page.clock.runFor(4000);
  await page.keyboard.press('Escape');
  await expect(page.getByText('Match paused')).toBeVisible();
  const pausedTime = await time.textContent();
  await page.clock.runFor(3000);
  await expect(time).toHaveText(pausedTime ?? '');
  await page.getByRole('button', { name: 'Resume match' }).click();
  await page.clock.runFor(1200);
  await expect(time).not.toHaveText(pausedTime ?? '');

  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.getByText('Match paused')).toBeVisible();
  await page.getByRole('button', { name: 'Restart match' }).click();
  await expect(time).toHaveText('3:00');
  await expect(blue).toHaveText('0');

  await page.clock.runFor(184_000);
  await expect(time).toHaveText('0:00');
  await expect(page.getByText('Draw', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible();
  expect(requests).toEqual([]);
});

test('3-a-side highlights selection, honors each switch key, and shows shot charge', async ({ page }) => {
  const start = new Date('2026-12-05T12:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 1000));
  await page.goto(origin);
  await expect(page.getByText('Local 3-a-side')).toBeVisible();
  await page.getByRole('button', { name: 'Kick off' }).click();
  await page.clock.runFor(3100);
  const pitch = page.getByLabel('Football pitch');
  const blue = page.getByLabel('Blue active player');
  const red = page.getByLabel('Red active player');
  await expect(blue).toHaveText('1');
  await expect(red).toHaveText('1');

  await page.keyboard.press('q');
  await page.keyboard.press('ShiftRight');
  await page.clock.runFor(200);
  await expect(blue).toHaveText('2');
  await expect(red).toHaveText('2');
  await page.clock.runFor(700);
  await expect(blue).toHaveText('1');
  await expect(red).toHaveText('1');

  const rings = await position(pitch, '#cbf27f');
  await page.keyboard.down('Space');
  await page.clock.runFor(670);
  const charged = await position(pitch, '#cbf27f');
  expect(charged.coverage).toBeGreaterThan(rings.coverage + 10);
  await page.keyboard.down('d');
  await page.keyboard.down('ArrowUp');
  await page.clock.runFor(550);
  await page.keyboard.up('d');
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('Space');
  await page.clock.runFor(1600);
  await expect(page.getByLabel('Blue score')).toHaveText('1');
});
