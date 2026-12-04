/**
 * Serviço de Patrimônio real sobre um banco de mentira em memória: posse por
 * usuário, coerência de método e datas, limites e o Patrimônio Total.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const USER = '507f1f77bcf86cd799439011';
const OTHER = '507f1f77bcf86cd799439022';
const NOW = new Date('2026-12-04T15:00:00Z');

const db = { assets: [], wallets: [], snapshots: [], seq: 0 };

const matches = (doc, filter) => Object.entries(filter).every(([k, v]) => String(doc[k]) === String(v));

const hydrate = (raw) => ({
    ...raw,
    toObject() { const { toObject, set, save, ...plain } = this; return structuredClone(plain); },
    set(field, value) { this[field] = value; },
    async save() {
        const i = db.assets.findIndex((a) => String(a._id) === String(this._id));
        const { toObject, set, save, ...plain } = this;
        db.assets[i] = structuredClone(plain);
        return this;
    },
});

vi.mock('../models/RealAsset.js', async () => {
    const actual = await vi.importActual('../models/RealAsset.js');
    return {
        ...actual,
        default: {
            find: (filter) => ({
                sort: () => ({ lean: async () => db.assets.filter((a) => matches(a, filter)).map((a) => structuredClone(a)) }),
            }),
            findOne: async (filter) => {
                const found = db.assets.find((a) => matches(a, filter));
                return found ? hydrate(structuredClone(found)) : null;
            },
            countDocuments: async (filter) => db.assets.filter((a) => matches(a, filter)).length,
            create: async (doc) => {
                db.seq += 1;
                const _id = `64b000000000000000000${String(db.seq).padStart(3, '0')}`;
                const stored = { _id, ...structuredClone(doc) };
                db.assets.push(stored);
                return hydrate(structuredClone(stored));
            },
            deleteOne: async (filter) => {
                const before = db.assets.length;
                db.assets = db.assets.filter((a) => !matches(a, filter));
                return { deletedCount: before - db.assets.length };
            },
        },
    };
});

vi.mock('../models/Wallet.js', () => ({
    default: { find: (filter) => ({ select: () => ({ lean: async () => db.wallets.filter((w) => matches(w, filter)) }) }) },
}));

vi.mock('../models/WalletSnapshot.js', () => ({
    default: {
        aggregate: async (pipeline) => {
            const user = String(pipeline[0].$match.user);
            const latest = new Map();
            for (const s of db.snapshots.filter((x) => String(x.user) === user)) {
                const cur = latest.get(s.wallet);
                if (!cur || s.date > cur.date) latest.set(s.wallet, s);
            }
            return [...latest.values()].map((s) => ({ _id: s.wallet, equity: s.totalEquity, date: s.date }));
        },
    },
}));

const indexCalls = [];
vi.mock('../services/economicIndexMonthlyService.js', () => ({
    loadMonthlyIndexes: async (series, since) => {
        indexCalls.push({ series, since });
        return { IPCA: new Map([['2026-02', 1], ['2026-03', 1], ['2026-04', 1], ['2026-05', 1], ['2026-06', 1],
            ['2026-07', 1], ['2026-08', 1], ['2026-09', 1], ['2026-10', 1]]) };
    },
}));

const svc = await import('../services/realAssetService.js');

const house = (over = {}) => ({
    kind: 'IMOVEL', name: 'Casa', acquisitionDate: '2026-01-10', acquisitionValue: 400000, valuationMethod: 'MANUAL', ...over,
});

beforeEach(() => {
    db.assets = []; db.wallets = []; db.snapshots = []; db.seq = 0;
    indexCalls.length = 0;
});

describe('criação', () => {
    it('cria o bem e devolve o valor de hoje', async () => {
        const view = await svc.createRealAsset(USER, house(), NOW);
        expect(view).toMatchObject({ kind: 'IMOVEL', name: 'Casa', acquisitionDate: '2026-01-10', acquisitionValue: 400000 });
        expect(view.valuation).toMatchObject({ value: 400000, source: 'ACQUISITION' });
        expect(view.gain).toBe(0);
    });

    it('INDEX sem índice é recusado; parâmetro de outro método é descartado', async () => {
        await expect(svc.createRealAsset(USER, house({ valuationMethod: 'INDEX' }), NOW)).rejects.toThrow('índice');
        const view = await svc.createRealAsset(USER, house({ indexSeries: 'IPCA', depreciationPctYear: 10 }), NOW);
        expect(view).toMatchObject({ indexSeries: null, depreciationPctYear: null });
    });

    it('compra no futuro é recusada', async () => {
        await expect(svc.createRealAsset(USER, house({ acquisitionDate: '2026-12-05' }), NOW))
            .rejects.toMatchObject({ statusCode: 400 });
    });

    it('para no limite de bens por usuário com 409', async () => {
        for (let i = 0; i < svc.MAX_REAL_ASSETS_PER_USER; i += 1) {
            db.assets.push({ _id: `x${i}`, user: USER, ...house() });
        }
        await expect(svc.createRealAsset(USER, house(), NOW)).rejects.toMatchObject({ statusCode: 409 });
    });

    it('INDEX corrige pelo índice carregado desde o mês da compra', async () => {
        const view = await svc.createRealAsset(USER, house({ valuationMethod: 'INDEX', indexSeries: 'IPCA' }), NOW);
        expect(indexCalls).toEqual([{ series: ['IPCA'], since: '2026-01' }]);
        expect(view.valuation.indexThrough).toBe('2026-10');
        expect(view.valuation.value).toBe(437474.11);
    });
});

describe('posse', () => {
    it('bem de outro usuário é 404 em editar, reavaliar e apagar', async () => {
        const { id } = await svc.createRealAsset(OTHER, house(), NOW);
        await expect(svc.updateRealAsset(USER, id, { name: 'X' }, NOW)).rejects.toMatchObject({ statusCode: 404 });
        await expect(svc.addManualValuation(USER, id, { date: '2026-06-01', value: 1 }, NOW)).rejects.toMatchObject({ statusCode: 404 });
        await expect(svc.deleteRealAsset(USER, id)).rejects.toMatchObject({ statusCode: 404 });
        expect(db.assets).toHaveLength(1);
    });

    it('id malformado é 404, não erro de cast', async () => {
        await expect(svc.deleteRealAsset(USER, 'nao-e-id')).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe('edição e reavaliação', () => {
    it('a reavaliação manual vira a base e a mesma data substitui a anterior', async () => {
        const { id } = await svc.createRealAsset(USER, house(), NOW);
        await svc.addManualValuation(USER, id, { date: '2026-06-01', value: 450000 }, NOW);
        const view = await svc.addManualValuation(USER, id, { date: '2026-06-01', value: 455000 }, NOW);
        expect(view.manualValuations).toEqual([{ date: '2026-06-01', value: 455000 }]);
        expect(view.valuation).toMatchObject({ value: 455000, source: 'MANUAL' });
        expect(view.gainPct).toBeCloseTo(13.75, 2);
    });

    it('reavaliação antes da compra ou no futuro é recusada', async () => {
        const { id } = await svc.createRealAsset(USER, house(), NOW);
        await expect(svc.addManualValuation(USER, id, { date: '2025-12-31', value: 1 }, NOW)).rejects.toThrow('entre a compra e hoje');
        await expect(svc.addManualValuation(USER, id, { date: '2026-12-05', value: 1 }, NOW)).rejects.toThrow('entre a compra e hoje');
    });

    it('mudar a compra para depois de uma reavaliação é recusado', async () => {
        const { id } = await svc.createRealAsset(USER, house(), NOW);
        await svc.addManualValuation(USER, id, { date: '2026-03-01', value: 410000 }, NOW);
        await expect(svc.updateRealAsset(USER, id, { acquisitionDate: '2026-04-01' }, NOW)).rejects.toThrow('anterior');
    });

    it('vender zera o valor; desfazer a venda limpa o valor de venda', async () => {
        const { id } = await svc.createRealAsset(USER, house(), NOW);
        const sold = await svc.updateRealAsset(USER, id, { soldAt: '2026-11-01', soldValue: 480000 }, NOW);
        expect(sold.valuation).toMatchObject({ value: 0, source: 'SOLD' });
        expect(sold.gain).toBeNull();
        const back = await svc.updateRealAsset(USER, id, { soldAt: null }, NOW);
        expect(back).toMatchObject({ soldAt: null, soldValue: null });
        expect(back.valuation.value).toBe(400000);
    });

    it('venda antes da compra é recusada', async () => {
        const { id } = await svc.createRealAsset(USER, house(), NOW);
        await expect(svc.updateRealAsset(USER, id, { soldAt: '2025-01-01' }, NOW)).rejects.toThrow('venda');
    });
});

describe('getOverview — Patrimônio Total', () => {
    it('soma o último snapshot de cada carteira e os bens vivos; vendido não entra', async () => {
        db.wallets = [{ _id: 'w1', user: USER, name: 'Principal' }, { _id: 'w2', user: USER, name: 'Nova' }];
        db.snapshots = [
            { user: USER, wallet: 'w1', date: new Date('2026-12-02'), totalEquity: 100000 },
            { user: USER, wallet: 'w1', date: new Date('2026-12-03'), totalEquity: 101000.5 },
            { user: OTHER, wallet: 'w9', date: new Date('2026-12-03'), totalEquity: 999 },
        ];
        await svc.createRealAsset(USER, house(), NOW);
        await svc.createRealAsset(USER, house({ kind: 'VEICULO', name: 'Carro', acquisitionValue: 90000 }), NOW);
        const sold = await svc.createRealAsset(USER, house({ name: 'Antiga' }), NOW);
        await svc.updateRealAsset(USER, sold.id, { soldAt: '2026-05-01' }, NOW);

        const { assets, summary } = await svc.getOverview(USER, NOW);
        expect(assets).toHaveLength(3);
        expect(summary.realAssets).toEqual({ total: 490000, byKind: { IMOVEL: 400000, VEICULO: 90000 }, count: 2, staleCount: 0 });
        expect(summary.investments).toEqual({
            total: 101000.5,
            wallets: [
                { id: 'w1', name: 'Principal', equity: 101000.5, date: '2026-12-03' },
                { id: 'w2', name: 'Nova', equity: null, date: null },
            ],
        });
        expect(summary.total).toBe(591000.5);
    });
});
