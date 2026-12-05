import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { installPeerMetrics, measurePeers } from './peer-metrics';

const passphrase = randomBytes(24).toString('base64url');
let server: ViteDevServer | undefined;
let baseURL: string;

test.beforeAll(async () => {
  const stored = process.env.BACKYARD_OWNER_PASSPHRASE;
  process.env.BACKYARD_OWNER_PASSPHRASE = passphrase;
  try {
    server = await createServer({ server: { port: 0 } });
    await server.listen();
    const url = server.resolvedUrls?.local[0];
    if (!url) throw new Error('Missing local browser test server URL');
    baseURL = new URL(url).origin;
  } finally {
    if (stored === undefined) delete process.env.BACKYARD_OWNER_PASSPHRASE;
    else process.env.BACKYARD_OWNER_PASSPHRASE = stored;
  }
});

test.afterAll(async () => { await server?.close(); });

async function send(page: Page, message: string) {
  if (!(await page.getByLabel('Test message').isVisible())) await page.getByText('Test messages', { exact: true }).click();
  await page.getByLabel('Test message').fill(message);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
}

test('a private Rooms lobby admits two players and exchanges peer data', async ({ browser, browserName }, info) => {
  const hostContext = await browser.newContext(browserName === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {});
  const guestContext = await browser.newContext();
  const thirdContext = await browser.newContext();

  try {
    const host = await hostContext.newPage();
    const guest = await guestContext.newPage();
    const third = await thirdContext.newPage();
    await host.goto(baseURL);
    await host.getByLabel('Owner passphrase').fill(passphrase);
    await host.getByRole('button', { name: 'Sign in' }).click();
    await host.getByRole('button', { name: 'Create room' }).click();
    await expect(host.getByRole('status', { name: 'Peer connection' })).toHaveText('Waiting for a guest');
    await expect(host.getByRole('button', { name: 'Mark ready' })).toBeDisabled();
    const invite = await host.getByLabel('Invite link').inputValue();
    if (browserName === 'chromium') {
      await host.getByRole('button', { name: 'Copy link' }).click();
      await expect(host.getByText('Invite link copied.')).toBeVisible();
      expect(await host.evaluate(() => navigator.clipboard.readText()) === invite).toBe(true);
    }
    const inviteUrl = new URL(invite);
    expect(inviteUrl.origin).toBe(baseURL);
    expect(inviteUrl.search).toBe('');
    await guest.goto(invite);
    expect(new URL(guest.url()).hash).toBe('');
    await guest.getByRole('button', { name: 'Join room' }).click();

    for (const page of [host, guest]) {
      await expect(page.getByRole('status', { name: 'Peer connection' })).toHaveText('Connected');
      await expect(page.getByLabel('Connection path')).toHaveText('Direct WebRTC');
    }
    const hostPath = await host.getByLabel('Connection path').getAttribute('title');
    const guestPath = await guest.getByLabel('Connection path').getAttribute('title');
    info.annotations.push({ type: 'ICE path', description: `Host ${hostPath}, guest ${guestPath}` });

    await third.goto(invite);
    await third.getByRole('button', { name: 'Join room' }).click();
    await expect(third.getByRole('alert')).toHaveText('This room already has a guest.');

    await host.getByRole('button', { name: 'Mark ready' }).click();
    await expect(host.getByRole('button', { name: 'Mark unready' })).toBeVisible();
    await expect(host.getByRole('status', { name: 'Lobby next step' })).toHaveText('Waiting for the other player to mark ready.');
    await expect(host.getByLabel('Football pitch')).toHaveCount(0);

    await send(host, 'Hello from the host');
    await expect(guest.getByRole('log')).toHaveText('Hello from the host');
    await send(guest, 'Hello from the guest');
    await expect(host.getByRole('log')).toHaveText('Hello from the guest');

    await host.getByRole('button', { name: 'Measure ping' }).click();
    await expect(host.getByLabel('Round-trip time')).toHaveText(/^\d+\.\d ms$/);

    await guest.getByRole('button', { name: 'Leave room' }).click();
    await expect(guest.getByRole('heading', { name: 'Join a room' })).toBeVisible();
    await expect(host.getByRole('status', { name: 'Peer connection' })).toHaveText('Waiting for a guest');
    await host.getByRole('button', { name: 'Leave room' }).click();
    await expect(host.getByRole('button', { name: 'Create room' })).toBeVisible();
    await host.getByRole('button', { name: 'Sign out' }).click();
    await expect(host.getByLabel('Owner passphrase')).toBeVisible();
  } finally {
    await Promise.all([hostContext.close(), guestContext.close(), thirdContext.close()]);
  }
});

test('the lobby shows a useful error for an invalid invitation', async ({ page }) => {
  await page.goto(baseURL);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await page.getByLabel('Invitation').fill('invalid-test-invite');
  await page.getByRole('button', { name: 'Join room' }).click();
  await expect(page.getByRole('alert')).toHaveText('That invitation is invalid or has expired.');
});

test('the host can replace an expired invite from the lobby', async ({ page }) => {
  await page.clock.install({ time: new Date() });
  await page.goto(baseURL);
  await page.getByLabel('Owner passphrase').fill(passphrase);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Create room' }).click();
  const link = page.getByLabel('Invite link');
  const original = await link.inputValue();
  await page.clock.fastForward(301_000);
  await expect(page.getByText('This link expired. Generate a new one to invite your friend.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy link' })).toBeDisabled();
  await page.clock.setSystemTime(new Date());
  await page.getByRole('button', { name: 'Generate new link' }).click();
  await expect(link).not.toHaveValue(original);
  await expect(page.getByRole('button', { name: 'Copy link' })).toBeEnabled();
  await page.getByRole('button', { name: 'Leave room' }).click();
});

async function advanceToResult(host: Page, result: string) {
  const [minutes, seconds] = (await host.getByLabel('Match time').innerText()).split(':').map(Number);
  await host.clock.runFor((minutes * 60 + seconds - 1) * 1000);
  await expect.poll(async () => {
    await host.clock.runFor(100);
    return host.getByText(result, { exact: true }).count();
  }, { intervals: [50] }).toBe(1);
}

test('visibility and refresh preserve only the live host match', async ({ browser }, info) => {
  test.setTimeout(100_000);
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  try {
    const host = await hostContext.newPage();
    const guest = await guestContext.newPage();
    await Promise.all([host, guest].map(installPeerMetrics));
    await host.goto(baseURL);
    await host.getByLabel('Owner passphrase').fill(passphrase);
    await host.getByRole('button', { name: 'Sign in' }).click();
    await host.getByRole('button', { name: 'Create room' }).click();
    await guest.goto(await host.getByLabel('Invite link').inputValue());
    await guest.getByRole('button', { name: 'Join room' }).click();
    await Promise.all([host, guest].map((page) => expect(page.getByRole('status', { name: 'Peer connection' })).toHaveText('Connected')));
    await host.getByRole('button', { name: 'Mark ready' }).click();
    await guest.getByRole('button', { name: 'Mark ready' }).click();
    await expect(guest.getByLabel('Match time')).toHaveText(/^2:\d\d$/);

    const metrics = await measurePeers(host, guest);
    await info.attach('loopback-peer-metrics', { body: JSON.stringify(metrics, null, 2), contentType: 'application/json' });
    if (process.env.BACKYARD_NET_REPORT === '1') console.log(JSON.stringify(metrics));
    expect(metrics.host.snapshotHz).toBeGreaterThan(5);
    expect(metrics.guest.inputHz).toBeGreaterThan(10);
    expect(metrics.host.peakQueuedBytes).toBeLessThanOrEqual(24 * 1024);
    expect(metrics.guest.peakQueuedBytes).toBeLessThanOrEqual(24 * 1024);
    expect(metrics.roomsActions.length).toBeLessThan(16);
    expect(metrics.roomsActions.every((action) => action === 'sync')).toBe(true);

    await guest.getByLabel('Football pitch').click();
    await guest.keyboard.down('d');
    await host.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(guest.getByText('Host tab paused', { exact: true })).toBeVisible();
    const pausedTime = await guest.getByLabel('Match time').innerText();
    await host.waitForTimeout(1250);
    await expect(host.getByLabel('Match time')).toHaveText(pausedTime);
    await expect(guest.getByLabel('Match time')).toHaveText(pausedTime);
    await host.evaluate(() => {
      Reflect.deleteProperty(document, 'hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(guest.getByText('Host tab paused', { exact: true })).toHaveCount(0);
    await guest.keyboard.up('d');
    await expect(guest.getByLabel('Match time')).not.toHaveText(pausedTime);

    await guest.reload();
    await expect(guest.getByText('Room restored. Mark ready once the connection returns.')).toBeVisible();
    await Promise.all([host, guest].map((page) => expect(page.getByRole('button', { name: 'Mark ready' })).toBeEnabled()));
    await host.getByRole('button', { name: 'Mark ready' }).click();
    await guest.getByRole('button', { name: 'Mark ready' }).click();
    await expect(guest.getByLabel('Football pitch')).toBeVisible();
    await expect(guest.getByLabel('Match time')).toHaveText(/^2:\d\d$/);

    await host.reload();
    await expect(host.getByText('Refreshing ended the previous match. Create a new room to play again.')).toBeVisible();
    await expect(host.getByRole('button', { name: 'Create room' })).toBeVisible();
    await expect(guest.getByRole('heading', { name: 'Join a room' })).toBeVisible();
    await expect(guest.getByLabel('Football pitch')).toHaveCount(0);
    expect(await guest.evaluate(() => sessionStorage.getItem('backyard-football.room') === null)).toBe(true);
  } finally {
    await Promise.all([hostContext.close(), guestContext.close()]);
  }
});

test('a Rooms match supports keyboard entry, reconnect, repeated rematches, leaving and rejoining', async ({ browser }) => {
  test.setTimeout(155_000);
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  try {
    const host = await hostContext.newPage();
    const guest = await guestContext.newPage();
    await host.addInitScript(() => {
      const original = RTCPeerConnection.prototype.createDataChannel;
      const channels: RTCDataChannel[] = [];
      RTCPeerConnection.prototype.createDataChannel = function (...args) {
        const channel = original.apply(this, args);
        channels.push(channel);
        return channel;
      };
      Object.defineProperty(window, '__testChannels', { value: channels });
    });
    await host.clock.install({ time: new Date() });
    await host.goto(baseURL);
    await host.getByLabel('Owner passphrase').fill(passphrase);
    await host.getByRole('button', { name: 'Sign in' }).click();
    await host.getByRole('button', { name: 'Create room' }).click();
    await guest.goto(await host.getByLabel('Invite link').inputValue());
    const join = guest.getByRole('button', { name: 'Join room' });
    await expect(join).toBeFocused();
    await join.press('Enter');
    await Promise.all([host, guest].map((page) => expect(page.getByRole('status', { name: 'Peer connection' })).toHaveText('Connected')));
    await host.getByRole('button', { name: 'Mark ready' }).click();
    await expect(host.getByLabel('Football pitch')).toHaveCount(0);
    await guest.getByRole('button', { name: 'Mark ready' }).click();
    await Promise.all([host, guest].map((page) => expect(page.getByLabel('Football pitch')).toBeVisible()));
    await expect(guest.getByLabel('Football pitch')).toBeFocused();
    await expect(guest.getByRole('status', { name: 'Match connection' })).toHaveText('Connected');
    await expect(guest.getByLabel('Connection path')).toHaveText('Direct WebRTC');
    await expect(guest.getByLabel('Round-trip time')).toHaveText(/^\d+\.\d ms$/);
    await expect(host.getByLabel('Match time')).not.toHaveText('3:00');
    await host.getByLabel('Football pitch').click();
    await host.keyboard.down('w');
    await host.waitForTimeout(550);
    await host.keyboard.up('w');

    await guest.getByLabel('Football pitch').click();
    await guest.keyboard.press('q');
    await Promise.all([host, guest].map((page) => expect(page.getByLabel('Red active player')).toHaveText('2')));
    await expect(guest.getByLabel('Red active player')).toHaveText('1');
    await guest.keyboard.down('Space');
    await guest.waitForTimeout(700);
    await guest.keyboard.down('a');
    await guest.waitForTimeout(570);
    await guest.keyboard.up('a');
    await guest.keyboard.up('Space');
    await Promise.all([host, guest].map((page) => expect(page.getByLabel('Red score')).toHaveText('1')));

    await host.evaluate(() => {
      const channels = (window as Window & { __testChannels?: RTCDataChannel[] }).__testChannels;
      const channel = channels?.find((item) => item.ordered && item.readyState === 'open');
      if (!channel) throw new Error('No reliable Rooms channel to interrupt');
      channel.close();
    });
    await expect(host.getByText('Connection interrupted')).toBeVisible();
    await host.getByRole('button', { name: 'Reconnect' }).click();
    await Promise.all([host, guest].map((page) => expect(page.getByRole('button', { name: 'Mark ready' })).toBeVisible()));
    const frozen = await host.getByLabel('Match time').textContent();
    await host.waitForTimeout(500);
    await expect(host.getByLabel('Match time')).toHaveText(frozen ?? '');
    await host.getByRole('button', { name: 'Mark ready' }).click();
    await guest.getByRole('button', { name: 'Mark ready' }).click();
    await expect(host.getByText('Waiting to resume')).toHaveCount(0);
    await expect(guest.getByText('Waiting to resume')).toHaveCount(0);
    await Promise.all([host, guest].map((page) => expect(page.getByLabel('Red score')).toHaveText('1')));

    const channels = () => host.evaluate(() => {
      const created = (window as Window & { __testChannels?: RTCDataChannel[] }).__testChannels;
      if (!created) throw new Error('Expected the Rooms channel observer');
      return { total: created.length, live: created.filter((channel) => channel.readyState !== 'closed').length };
    });
    const beforeRematches = await channels();
    expect(beforeRematches.live).toBeGreaterThan(0);
    await host.clock.pauseAt(new Date(await host.evaluate(() => Date.now()) + 500));
    await advanceToResult(host, 'Red wins');
    for (const page of [host, guest]) {
      await expect(page.getByText('Red wins', { exact: true })).toBeVisible();
      await expect(page.getByLabel('Match time')).toHaveText('0:00');
      await expect(page.getByLabel('Blue score')).toHaveText('0');
      await expect(page.getByLabel('Red score')).toHaveText('1');
      await expect(page.getByLabel('Next match countdown')).toHaveText('5s');
    }

    await host.clock.runFor(2100);
    await Promise.all([host, guest].map((page) => expect(page.getByLabel('Next match countdown')).toHaveText('3s')));
    await host.clock.runFor(3000);
    await expect.poll(async () => {
      await host.clock.runFor(100);
      return guest.getByLabel('Red score').innerText();
    }, { intervals: [50] }).toBe('0');
    await host.clock.runFor(4400);
    for (const page of [host, guest]) {
      await expect(page.getByLabel('Next match countdown')).toHaveCount(0);
      await expect(page.getByLabel('Blue score')).toHaveText('0');
      await expect(page.getByLabel('Red score')).toHaveText('0');
      await expect(page.getByLabel('Match time')).toHaveText(/^2:\d\d$/);
    }

    await guest.setViewportSize({ width: 390, height: 820 });
    const pitch = guest.getByLabel('Football pitch');
    await expect(pitch).toBeVisible();
    const size = await pitch.boundingBox();
    expect(size!.width / size!.height).toBeCloseTo(1032 / 612, 2);
    expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

    await advanceToResult(host, 'Draw');
    await expect(guest.getByText('Draw', { exact: true })).toBeVisible();
    await expect(guest.getByLabel('Next match countdown')).toHaveText('5s');
    await host.clock.runFor(5150);
    await expect.poll(async () => {
      await host.clock.runFor(100);
      return guest.getByLabel('Match time').innerText();
    }, { intervals: [50] }).toBe('3:00');
    expect(await channels()).toEqual(beforeRematches);

    await guest.getByRole('button', { name: 'Leave room' }).click();
    await expect(guest.getByRole('heading', { name: 'Join a room' })).toBeVisible();
    await expect.poll(async () => {
      await host.clock.runFor(300);
      return host.getByText('The other player left the match.').count();
    }, { intervals: [50] }).toBe(1);
    await expect(host.getByLabel('Football pitch')).toHaveCount(0);
    await host.getByRole('button', { name: 'Generate new link' }).click();
    await expect(host.getByText('New invite link ready to share.')).toBeVisible();
    const fresh = await host.getByLabel('Invite link').inputValue();
    await guest.goto(fresh);
    await expect(join).toBeFocused();
    expect(new URL(guest.url()).hash).toBe('');
    await join.press('Enter');
    await expect(guest.getByRole('heading', { name: 'Room lobby' })).toBeVisible();
    await expect(guest.getByLabel('Football pitch')).toHaveCount(0);
    await guest.getByRole('button', { name: 'Leave room' }).click();
    await host.getByRole('button', { name: 'Leave room' }).click();
    await expect(host.getByRole('button', { name: 'Create room' })).toBeVisible();
    await expect.poll(async () => (await channels()).live).toBe(0);
    let callsAfterLeaving = 0;
    host.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/rooms') callsAfterLeaving += 1;
    });
    await host.clock.runFor(5500);
    expect(callsAfterLeaving).toBe(0);
  } finally {
    await Promise.all([hostContext.close(), guestContext.close()]);
  }
});
