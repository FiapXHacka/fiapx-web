import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, problemMessage, videoApi } from './api';
import { timeOf } from './frames';
import { profileFromToken } from './session';
import { contentTypeOf, createLimiter, MAX_SIZE_BYTES, rejectionOf, withRetry } from './upload';
import { listZip, readEntry, type ReadRange } from './zip';
import { readFileSync } from 'node:fs';

describe('upload rules', () => {
  it('derives the content type from the extension, whatever its case', () => {
    expect(contentTypeOf('Aula.1.MKV')).toBe('video/x-matroska');
    expect(contentTypeOf('mp4')).toBeNull();
  });

  it('refuses what video-api would refuse', () => {
    expect(rejectionOf({ name: 'a.mp4', size: MAX_SIZE_BYTES })).toBeNull();
    expect(rejectionOf({ name: 'a.mp4', size: MAX_SIZE_BYTES + 1 })).toMatch('500 MB');
    expect(rejectionOf({ name: 'a.txt', size: 1 })).toMatch('Formato');
    expect(rejectionOf({ name: 'a.mp4', size: 0 })).toMatch('vazio');
  });

  it('runs at most the limit at once and survives failures', async () => {
    const limit = createLimiter(2);
    let running = 0;
    let peak = 0;
    const results = await Promise.allSettled(
      [1, 2, 3, 4, 5].map((n) =>
        limit(async () => {
          peak = Math.max(peak, ++running);
          await new Promise((r) => setTimeout(r, 5));
          running--;
          if (n === 1) throw new Error('failed');
          return n;
        }),
      ),
    );
    expect(peak).toBe(2);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(4);
  });
});

describe('problem details', () => {
  it('prefers field errors, then the detail', () => {
    expect(problemMessage(400, { detail: 'x', errors: { fileName: ['a'], sizeBytes: ['b'] } })).toBe('a b');
    expect(problemMessage(409, { title: 't', detail: 'd' })).toBe('d');
    expect(problemMessage(502, null)).toMatch('indisponível');
  });
});

it('reads an accented name from the token', () => {
  const payload = Buffer.from(JSON.stringify({ name: 'João' })).toString('base64url');
  expect(profileFromToken(`h.${payload}.s`).name).toBe('João');
  expect(profileFromToken('garbage').name).toBe('');
});

describe('withRetry', () => {
  const signal = new AbortController().signal;

  it('repeats temporary failures only', async () => {
    const flaky = vi.fn().mockRejectedValueOnce(new ApiError(503, 'x')).mockResolvedValue('ok');
    await expect(withRetry(flaky, signal, [1])).resolves.toBe('ok');

    const refused = vi.fn().mockRejectedValue(new ApiError(409, 'x'));
    await expect(withRetry(refused, signal, [1, 1])).rejects.toThrow('x');
    expect(refused).toHaveBeenCalledTimes(1);
  });

  it('gives up after the last delay', async () => {
    const down = vi.fn().mockRejectedValue(new ApiError(0, 'x'));
    await expect(withRetry(down, signal, [1, 1])).rejects.toThrow('x');
    expect(down).toHaveBeenCalledTimes(3);
  });
});

describe('expired token', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('waits for the new sign-in and repeats the call with the new token', async () => {
    let token = 'old';
    const fetch = vi.fn(async (_: string, init: RequestInit) =>
      new Headers(init.headers).get('Authorization') === 'Bearer new'
        ? Response.json({ items: [], total: 0 })
        : new Response(null, { status: 401 }),
    );
    vi.stubGlobal('fetch', fetch);
    const renew = vi.fn(async () => void (token = 'new'));
    await expect(videoApi({ token: () => token, renew }).list(1, null)).resolves.toMatchObject({ total: 0 });
    expect(renew).toHaveBeenCalledTimes(1);
  });
});

describe('images inside a .zip written by the platform', () => {
  const zip = new Uint8Array(readFileSync(new URL('../public/exemplo.zip', import.meta.url)));
  let bytesRead = 0;
  const read: ReadRange = async (start, end) => {
    bytesRead += end - start;
    return zip.slice(start, end);
  };

  it('opens one image without reading the others', async () => {
    const entries = await listZip(read, zip.length);
    expect(entries.map((e) => e.name)).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((n) => `frame_000${n}.png`));
    const image = new Uint8Array(await (await readEntry(read, entries[3]!, 'image/png')).arrayBuffer());
    expect([...image.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(new TextDecoder().decode(image.slice(-8, -4))).toBe('IEND');
    expect(bytesRead).toBeLessThan(zip.length / 2);
  });

  it('refuses a file that is not a .zip', async () => {
    await expect(listZip(async () => new Uint8Array(100), 100)).rejects.toThrow('Baixe o .zip');
  });

  it('shows the time of each image', () => {
    expect([0, 59, 60, 599].map(timeOf)).toEqual(['0:00', '0:59', '1:00', '9:59']);
  });
});
