import { describe, expect, it, vi } from 'vitest';
import { initialInvite, invitationLink, pastedInvite } from '../src/rooms';

const app = 'https://fork.example.com';

describe('lobby invitations', () => {
  it('puts the SDK code in the fragment and returns a clean address after reading it', () => {
    const code = 'ri1_fixture+value';
    const link = new URL(invitationLink(app, code));
    expect(link.origin).toBe(app);
    expect(link.search).toBe('');
    expect(initialInvite(link)).toEqual({ code, cleanUrl: `${app}/` });
  });

  it('accepts codes and local invitation links', () => {
    expect(pastedInvite('  ri1_fixture  ', app)).toBe('ri1_fixture');
    expect(pastedInvite(invitationLink(app, 'ri1_fixture'), app)).toBe('ri1_fixture');
  });

  it('rejects invitation links for a different deployment', () => {
    expect(pastedInvite(invitationLink('https://other.example.com', 'ri1_fixture'), app)).toBeUndefined();
    expect(pastedInvite(`${app}/`, app)).toBeUndefined();
  });
});

describe('Vercel Rooms function', () => {
  it('reports missing production configuration without falling back to local storage', async () => {
    vi.stubEnv('BACKYARD_ROOMS_ORIGIN', undefined);
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', undefined);
    try {
      const { default: route } = await import('../api/rooms.mjs');
      const response = await route.fetch(new Request(`${app}/api/rooms`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Origin: app }, body: '{"action":"create"}',
      }));
      expect(response.status).toBe(503);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await response.json()).toEqual({ error: 'configuration-unavailable' });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('uses the configured fork origin and enforces owner authentication', async () => {
    vi.stubEnv('BACKYARD_ROOMS_ORIGIN', app);
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example.com');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'redis-test-fixture');
    vi.stubEnv('BACKYARD_OWNER_PASSPHRASE', 'passphrase-test-fixture');
    vi.stubEnv('BACKYARD_OWNER_VERIFIER', undefined);
    vi.stubEnv('BACKYARD_GUEST_TOKEN_KEY', undefined);
    const redis = vi.fn(() => { throw new Error('Unexpected Redis request'); });
    vi.stubGlobal('fetch', redis);
    const request = (origin: string) => new Request(`${app}/api/rooms`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: '{"action":"create"}',
    });
    try {
      const { default: route } = await import('../api/rooms.mjs');
      const crossOrigin = await route.fetch(request('https://other.example.com'));
      expect(crossOrigin.status).toBe(403);
      expect(await crossOrigin.json()).toEqual({ error: 'forbidden-origin' });
      const signedOut = await route.fetch(request(app));
      expect(signedOut.status).toBe(401);
      expect(await signedOut.json()).toEqual({ error: 'unauthorized' });
      expect(redis).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
});
