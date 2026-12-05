import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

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
  await page.getByLabel('Test message').fill(message);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
}

test('a private Rooms lobby admits two players and exchanges peer data', async ({ browser }, info) => {
  const hostContext = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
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
    await host.getByRole('button', { name: 'Copy link' }).click();
    await expect(host.getByText('Invite link copied.')).toBeVisible();
    const invite = await host.evaluate(() => navigator.clipboard.readText());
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
    await expect(host.getByText('Both players ready')).toHaveCount(0);
    await guest.getByRole('button', { name: 'Mark ready' }).click();
    await expect(host.getByText('Both players ready')).toBeVisible();
    await expect(guest.getByText('Both players ready')).toBeVisible();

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
