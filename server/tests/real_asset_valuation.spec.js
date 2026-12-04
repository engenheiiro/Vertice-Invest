import { describe, expect, it } from 'vitest';
import {
    accumulateIndex,
    resolveValuationBase,
    shiftMonth,
    valueRealAssetAt,
} from '../utils/realAssetValuation.js';

const house = (over = {}) => ({
    kind: 'IMOVEL',
    acquisitionDate: new Date('2025-01-15T12:00:00Z'),
    acquisitionValue: 500000,
    valuationMethod: 'MANUAL',
    manualValuations: [],
    ...over,
});

const ipca = new Map([
    ['2025-02', 1.0],
    ['2025-03', 0.5],
    ['2025-04', 0.4],
]);

describe('shiftMonth', () => {
    it('atravessa a virada do ano nos dois sentidos', () => {
        expect(shiftMonth('2025-12', 1)).toBe('2026-01');
        expect(shiftMonth('2026-01', -1)).toBe('2025-12');
        expect(shiftMonth('2026-03', -14)).toBe('2025-01');
    });
});

describe('resolveValuationBase', () => {
    it('sem atualização manual, a base é a aquisição', () => {
        expect(resolveValuationBase(house(), '2026-01-01')).toEqual({ dateKey: '2025-01-15', value: 500000, manual: false });
    });

    it('a atualização manual mais recente até a data vence; a futura é ignorada', () => {
        const asset = house({
            manualValuations: [
                { date: new Date('2025-06-10T12:00:00Z'), value: 520000 },
                { date: new Date('2025-09-10T12:00:00Z'), value: 560000 },
                { date: new Date('2026-02-10T12:00:00Z'), value: 600000 },
            ],
        });
        expect(resolveValuationBase(asset, '2025-12-31')).toEqual({ dateKey: '2025-09-10', value: 560000, manual: true });
    });
});

describe('accumulateIndex', () => {
    it('corrige a partir do mês SEGUINTE ao da base até o último mês fechado', () => {
        const r = accumulateIndex(ipca, '2025-01', '2025-05');
        expect(r.factor).toBeCloseTo(1.01 * 1.005 * 1.004, 10);
        expect(r.through).toBe('2025-04');
        expect(r.stale).toBe(false);
    });

    it('mês sem índice no meio interrompe a correção (não pula o buraco) e marca defasado', () => {
        const withGap = new Map([['2025-02', 1.0], ['2025-04', 0.4], ['2025-05', 0.3]]);
        const r = accumulateIndex(withGap, '2025-01', '2025-07');
        expect(r.factor).toBeCloseTo(1.01, 10);
        expect(r.through).toBe('2025-02');
        expect(r.stale).toBe(true);
    });

    it('série ausente não inventa taxa: fator 1 e defasado', () => {
        expect(accumulateIndex(undefined, '2025-01', '2025-12')).toEqual({ factor: 1, through: null, stale: true });
    });

    it('compra recente, sem mês esperado ainda, não é defasada', () => {
        expect(accumulateIndex(new Map(), '2025-11', '2025-12')).toEqual({ factor: 1, through: null, stale: false });
    });
});

describe('valueRealAssetAt', () => {
    it('antes da compra o bem não existe', () => {
        expect(valueRealAssetAt(house(), '2024-12-31')).toMatchObject({ value: null, source: 'NOT_OWNED' });
    });

    it('depois da venda vale zero', () => {
        const sold = house({ soldAt: new Date('2025-08-01T12:00:00Z'), soldValue: 540000 });
        expect(valueRealAssetAt(sold, '2025-08-01')).toMatchObject({ value: 0, source: 'SOLD' });
        expect(valueRealAssetAt(sold, '2025-07-31').source).toBe('ACQUISITION');
    });

    it('MANUAL sem atualização devolve a aquisição', () => {
        expect(valueRealAssetAt(house(), '2026-01-01')).toMatchObject({ value: 500000, source: 'ACQUISITION', stale: false });
    });

    it('INDEX corrige pelo IPCA e arredonda em centavos', () => {
        const asset = house({ valuationMethod: 'INDEX', indexSeries: 'IPCA' });
        const r = valueRealAssetAt(asset, '2025-05-20', { indexes: { IPCA: ipca } });
        expect(r.value).toBe(509555.1);
        expect(r).toMatchObject({ source: 'INDEX', indexThrough: '2025-04', stale: false });
    });

    it('INDEX parte da atualização manual, não da aquisição', () => {
        const asset = house({
            valuationMethod: 'INDEX',
            indexSeries: 'IPCA',
            manualValuations: [{ date: new Date('2025-03-05T12:00:00Z'), value: 600000 }],
        });
        const r = valueRealAssetAt(asset, '2025-05-20', { indexes: { IPCA: ipca } });
        expect(r.value).toBe(602400);
        expect(r.baseDate).toBe('2025-03-05');
    });

    it('DEPRECIATION compõe ao ano', () => {
        const car = house({
            kind: 'VEICULO',
            acquisitionDate: new Date('2024-01-01T00:00:00Z'),
            acquisitionValue: 100000,
            valuationMethod: 'DEPRECIATION',
            depreciationPctYear: 10,
        });
        // Conta por DIA civil (UTC): 730 dias = 1,9986 ano → 100.000 × 0,9^1,9986.
        const r = valueRealAssetAt(car, '2025-12-31T18:00:00Z');
        expect(r.value).toBe(81011.68);
        expect(r.source).toBe('DEPRECIATION');
    });

    it('data inválida não lança: o bem sai como não possuído', () => {
        expect(valueRealAssetAt(house(), 'xx').source).toBe('NOT_OWNED');
        expect(valueRealAssetAt(null, '2026-01-01').source).toBe('NOT_OWNED');
    });
});
