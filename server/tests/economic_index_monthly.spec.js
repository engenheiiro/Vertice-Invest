import { beforeEach, describe, expect, it, vi } from 'vitest';

const axiosGet = vi.fn();
vi.mock('axios', () => ({ default: { get: (...args) => axiosGet(...args) } }));
vi.mock('../utils/sourceHealth.js', () => ({ trackSource: async (_id, fn) => fn() }));
vi.mock('../config/logger.js', () => ({ default: { warn: vi.fn(), info: vi.fn() } }));

const bulkWrite = vi.fn(async () => ({}));
const find = vi.fn();
vi.mock('../models/EconomicIndex.js', () => ({ default: { bulkWrite: (...a) => bulkWrite(...a), find: (...a) => find(...a) } }));

const svc = await import('../services/economicIndexMonthlyService.js');

beforeEach(() => {
    axiosGet.mockReset();
    bulkWrite.mockClear();
    find.mockReset();
});

describe('parseSgsMonthly', () => {
    it('aceita vírgula, negativo (deflação do IGP-M) e descarta lixo', () => {
        expect(svc.parseSgsMonthly([
            { data: '01/09/2026', valor: '0,48' },
            { data: '01/10/2026', valor: '-0.21' },
            { data: '01/11/2026', valor: '' },
            { data: '2026-12-01', valor: '0.3' },
            { data: '01/13/2026', valor: '0.3' },
            { data: '01/08/2026', valor: '42' },
            null,
        ])).toEqual([{ month: '2026-09', pct: 0.48 }, { month: '2026-10', pct: -0.21 }]);
    });

    it('resposta que não é lista (HTML de erro) vira vazio', () => {
        expect(svc.parseSgsMonthly('<html>')).toEqual([]);
    });
});

describe('syncMonthlyIndexes', () => {
    it('grava por upsert série + dia 1 do mês, com timeout em toda chamada', async () => {
        axiosGet.mockResolvedValue({ data: [{ data: '01/10/2026', valor: '0.09' }] });
        const r = await svc.syncMonthlyIndexes();
        expect(r.success).toBe(true);
        expect(r.written.IPCA).toEqual({ months: 1, first: '2026-10', last: '2026-10' });
        expect(axiosGet.mock.calls.every(([, opts]) => opts.timeout > 0)).toBe(true);
        expect(axiosGet.mock.calls[0][0]).toContain('bcdata.sgs.433/dados/ultimos/');
        expect(bulkWrite.mock.calls[0][0][0].updateOne).toEqual({
            filter: { series: 'IPCA', date: new Date(Date.UTC(2026, 9, 1)) },
            update: { $set: { value: 0.09 } },
            upsert: true,
        });
    });

    it('backfill pede desde janeiro do ano; dry-run não escreve', async () => {
        axiosGet.mockResolvedValue({ data: [{ data: '01/01/2020', valor: '0.21' }] });
        const r = await svc.syncMonthlyIndexes({ sinceYear: 2020, dryRun: true });
        expect(axiosGet.mock.calls[0][0]).toContain('dataInicial=01/01/2020');
        expect(bulkWrite).not.toHaveBeenCalled();
        expect(r).toMatchObject({ success: true, dryRun: true });
    });

    it('fonte fora em uma série não impede a outra e o job sai como falha', async () => {
        axiosGet.mockImplementation(async (url) => {
            if (url.includes('sgs.433')) throw new Error('timeout');
            return { data: [{ data: '01/10/2026', valor: '0.5' }] };
        });
        const r = await svc.syncMonthlyIndexes();
        expect(r.success).toBe(false);
        expect(r.error).toContain('IPCA: timeout');
        expect(r.written.IGPM.months).toBe(1);
        expect(bulkWrite).toHaveBeenCalledTimes(1);
    });

    it('fonte sem dado não grava nada (nunca zero inventado)', async () => {
        axiosGet.mockResolvedValue({ data: [] });
        const r = await svc.syncMonthlyIndexes();
        expect(r.success).toBe(false);
        expect(bulkWrite).not.toHaveBeenCalled();
    });
});

describe('loadMonthlyIndexes', () => {
    it('monta Map mês → variação só das séries conhecidas', async () => {
        find.mockReturnValue({ select: () => ({ lean: async () => [
            { series: 'IPCA', date: new Date(Date.UTC(2026, 0, 1)), value: 0.16 },
            { series: 'IGPM', date: new Date(Date.UTC(2026, 0, 1)), value: -0.3 },
        ] }) });
        const out = await svc.loadMonthlyIndexes(['IPCA', 'IGPM', 'IPCA', 'SELIC'], '2026-01');
        expect(find.mock.calls[0][0]).toEqual({ series: { $in: ['IPCA', 'IGPM'] }, date: { $gte: new Date(Date.UTC(2026, 0, 1)) } });
        expect(out.IPCA.get('2026-01')).toBe(0.16);
        expect(out.IGPM.get('2026-01')).toBe(-0.3);
    });

    it('sem série pedida não consulta o banco', async () => {
        expect(await svc.loadMonthlyIndexes([], '2026-01')).toEqual({});
        expect(find).not.toHaveBeenCalled();
    });
});
