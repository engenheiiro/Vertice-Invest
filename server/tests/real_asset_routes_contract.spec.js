/**
 * Contrato HTTP de `/api/real-assets`: sem sessão é 401, corpo inválido é 400
 * antes do serviço, erro de regra vira o status dele, e o identificador do
 * usuário vem SEMPRE da sessão (nunca do corpo).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const SESSION_USER = '507f1f77bcf86cd799439011';
const ID = '64b000000000000000000001';

vi.mock('../middleware/authMiddleware.js', () => ({
    authenticateToken: (req, res, next) => {
        if (!req.headers['x-test-user']) return res.status(401).json({ message: 'Sem token.' });
        req.user = { id: req.headers['x-test-user'] };
        next();
    },
}));
vi.mock('../middleware/rateLimiters.js', () => ({ walletWriteLimiter: (_req, _res, next) => next() }));

const calls = [];
vi.mock('../services/realAssetService.js', () => {
    class RealAssetError extends Error {
        constructor(message, statusCode = 400) { super(message); this.statusCode = statusCode; }
    }
    const record = (name, result) => async (...args) => { calls.push({ name, args }); return result; };
    return {
        RealAssetError,
        getOverview: record('getOverview', { assets: [], summary: { total: 0 } }),
        createRealAsset: record('createRealAsset', { id: ID }),
        updateRealAsset: async (...args) => {
            calls.push({ name: 'updateRealAsset', args });
            throw new RealAssetError('Bem não encontrado.', 404);
        },
        addManualValuation: record('addManualValuation', { id: ID }),
        deleteRealAsset: record('deleteRealAsset', undefined),
    };
});

let server;
let base;

beforeAll(async () => {
    const express = (await import('express')).default;
    const { default: routes } = await import('../routes/realAssetRoutes.js');
    const app = express();
    app.use(express.json());
    app.use('/api/real-assets', routes);
    app.use((err, _req, res, _next) => res.status(500).json({ message: err.message }));
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    base = `http://127.0.0.1:${server.address().port}/api/real-assets`;
}, 30000);

afterAll(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => { calls.length = 0; });

const req = (path, { method = 'GET', body, user = SESSION_USER } = {}) => fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(user ? { 'x-test-user': user } : {}) },
    body: body ? JSON.stringify(body) : undefined,
});

const validBody = { kind: 'IMOVEL', name: 'Casa', acquisitionDate: '2026-01-10', acquisitionValue: 400000 };

describe('contrato de /api/real-assets', () => {
    it('sem sessão: 401 e o serviço nem é chamado', async () => {
        const res = await req('/', { user: null });
        expect(res.status).toBe(401);
        expect(calls).toHaveLength(0);
    });

    it('GET devolve 200 com bens e resumo do usuário da sessão', async () => {
        const res = await req('/');
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ assets: [], summary: { total: 0 } });
        expect(calls[0]).toEqual({ name: 'getOverview', args: [SESSION_USER] });
    });

    it('POST válido: 201, método padrão MANUAL, e `user` do corpo é ignorado', async () => {
        const res = await req('/', { method: 'POST', body: { ...validBody, user: '507f1f77bcf86cd799439099' } });
        expect(res.status).toBe(201);
        expect(calls[0].args[0]).toBe(SESSION_USER);
        expect(calls[0].args[1]).toMatchObject({ valuationMethod: 'MANUAL', acquisitionValue: 400000 });
    });

    it.each([
        [{ ...validBody, kind: 'BARCO' }, 'Tipo de bem inválido'],
        [{ ...validBody, name: '' }, 'Nome é obrigatório'],
        [{ ...validBody, acquisitionValue: 0 }, 'Valor de compra deve ser maior que zero'],
        [{ ...validBody, acquisitionDate: 'ontem' }, 'Data de compra inválida'],
        [{ ...validBody, valuationMethod: 'INDEX', indexSeries: 'SELIC' }, 'Índice inválido'],
    ])('POST inválido é 400 antes do serviço (%#)', async (body, message) => {
        const res = await req('/', { method: 'POST', body });
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ message });
        expect(calls).toHaveLength(0);
    });

    it('PUT com id malformado é 400; erro de regra do serviço vira o status dele', async () => {
        expect((await req('/abc', { method: 'PUT', body: { name: 'X' } })).status).toBe(400);
        const res = await req(`/${ID}`, { method: 'PUT', body: { name: 'X' } });
        expect(res.status).toBe(404);
        expect(await res.json()).toEqual({ message: 'Bem não encontrado.' });
    });

    it('POST de reavaliação valida valor e data', async () => {
        expect((await req(`/${ID}/valuations`, { method: 'POST', body: { date: '2026-06-01', value: -1 } })).status).toBe(400);
        const ok = await req(`/${ID}/valuations`, { method: 'POST', body: { date: '2026-06-01', value: 410000 } });
        expect(ok.status).toBe(200);
        expect(calls[0]).toMatchObject({ name: 'addManualValuation', args: [SESSION_USER, ID, { date: '2026-06-01', value: 410000 }] });
    });

    it('DELETE responde 204 sem corpo', async () => {
        const res = await req(`/${ID}`, { method: 'DELETE' });
        expect(res.status).toBe(204);
        expect(await res.text()).toBe('');
    });
});
