import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { realAssetsService } from './realAssets';
import { authService } from './auth';

/** Patrimônio real: verbos, URLs, corpos e a mensagem de erro do servidor. */

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

let apiSpy: ReturnType<typeof vi.spyOn<typeof authService, 'api'>>;

const lastCall = () => {
    const [url, options = {}] = apiSpy.mock.calls.at(-1) ?? ['', {}];
    return { url, method: options.method ?? 'GET', body: options.body ? JSON.parse(String(options.body)) : undefined };
};

beforeEach(() => {
    apiSpy = vi.spyOn(authService, 'api');
    apiSpy.mockImplementation(async () => json({ ok: true }));
});

afterEach(() => vi.restoreAllMocks());

describe('realAssetsService', () => {
    it.each([
        ['getOverview', () => realAssetsService.getOverview(), { url: '/api/real-assets', method: 'GET', body: undefined }],
        ['create', () => realAssetsService.create({ kind: 'IMOVEL', name: 'Casa' }), {
            url: '/api/real-assets', method: 'POST', body: { kind: 'IMOVEL', name: 'Casa' },
        }],
        ['update (id escapado)', () => realAssetsService.update('a/b', { soldAt: null }), {
            url: '/api/real-assets/a%2Fb', method: 'PUT', body: { soldAt: null },
        }],
        ['addValuation', () => realAssetsService.addValuation('r1', { date: '2026-06-01', value: 1 }), {
            url: '/api/real-assets/r1/valuations', method: 'POST', body: { date: '2026-06-01', value: 1 },
        }],
    ] as const)('%s', async (_n, call, expected) => {
        await expect(call()).resolves.toEqual({ ok: true });
        expect(lastCall()).toEqual(expected);
    });

    it('remove aceita 204 sem corpo', async () => {
        apiSpy.mockResolvedValueOnce(new Response(null, { status: 204 }));
        await expect(realAssetsService.remove('r1')).resolves.toBeUndefined();
        expect(lastCall()).toEqual({ url: '/api/real-assets/r1', method: 'DELETE', body: undefined });
    });

    it('erro traz a mensagem do servidor; sem corpo, a padrão', async () => {
        apiSpy.mockResolvedValueOnce(json({ message: 'Limite de 50 bens atingido.' }, 409));
        await expect(realAssetsService.create({})).rejects.toThrow('Limite de 50 bens atingido.');
        apiSpy.mockResolvedValueOnce(new Response('x', { status: 500 }));
        await expect(realAssetsService.getOverview()).rejects.toThrow('Falha ao carregar o patrimônio');
    });
});
