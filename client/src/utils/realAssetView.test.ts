import { describe, expect, it } from 'vitest';
import type { RealAsset, RealAssetSummary } from '../services/realAssets';
import {
    assetToForm,
    buildComposition,
    brazilToday,
    buildTotals,
    describeValuation,
    emptyForm,
    formToPayload,
    monthLabel,
    validateForm,
} from './realAssetView';

const asset = (over: Partial<RealAsset> = {}): RealAsset => ({
    id: 'r1',
    kind: 'IMOVEL',
    name: 'Casa',
    acquisitionDate: '2025-01-15',
    acquisitionValue: 500000,
    valuationMethod: 'INDEX',
    indexSeries: 'IPCA',
    depreciationPctYear: null,
    manualValuations: [],
    soldAt: null,
    soldValue: null,
    valuation: { value: 520000, source: 'INDEX', baseDate: '2025-01-15', baseValue: 500000, indexThrough: '2026-10', stale: false },
    gain: 20000,
    gainPct: 4,
    ...over,
});

const summary = (over: Partial<RealAssetSummary> = {}): RealAssetSummary => ({
    realAssets: { total: 600000, byKind: { IMOVEL: 520000, VEICULO: 80000 }, count: 2, staleCount: 0 },
    investments: {
        total: 150000,
        wallets: [
            { id: 'w1', name: 'Principal', equity: 100000, date: '2026-12-03' },
            { id: 'w2', name: 'Cripto', equity: 50000, date: '2026-12-03' },
            { id: 'w3', name: 'Nova', equity: null, date: null },
        ],
    },
    total: 750000,
    ...over,
});

describe('brazilToday', () => {
    it('às 22h de Brasília ainda é o mesmo dia (o UTC já virou)', () => {
        expect(brazilToday(new Date('2026-12-05T01:00:00Z'))).toBe('2026-12-04');
    });
});

describe('monthLabel', () => {
    it('formata e não lança em entrada ruim', () => {
        expect(monthLabel('2026-10')).toBe('out/2026');
        expect(monthLabel(null)).toBe('');
        expect(monthLabel('x')).toBe('');
    });
});

describe('describeValuation', () => {
    it('INDEX diz o índice e o mês; defasado avisa em amarelo', () => {
        expect(describeValuation(asset())).toEqual({ text: 'Corrigido pelo IPCA até out/2026', tone: 'neutral' });
        const stale = asset({ indexSeries: 'IGPM', valuation: { ...asset().valuation, indexThrough: '2026-07', stale: true } });
        expect(describeValuation(stale)).toEqual({ text: 'Corrigido pelo IGP-M até jul/2026 — índice atrasado', tone: 'warn' });
    });

    it('INDEX sem nenhum mês aplicado mostra a base', () => {
        const fresh = asset({ valuation: { ...asset().valuation, indexThrough: null, stale: false } });
        expect(describeValuation(fresh).text).toBe('Aguardando o IPCA publicado — valor de 15/01/2025');
    });

    it.each([
        [
            { valuationMethod: 'DEPRECIATION', depreciationPctYear: 12.5, valuation: { ...asset().valuation, source: 'DEPRECIATION' } },
            'Depreciação de 12,5% ao ano',
        ],
        [{ valuation: { ...asset().valuation, source: 'MANUAL', baseDate: '2026-06-01' } }, 'Atualizado por você em 01/06/2026'],
        [{ valuation: { ...asset().valuation, source: 'ACQUISITION' } }, 'Valor de compra'],
        [{ soldAt: '2026-11-01', valuation: { ...asset().valuation, source: 'SOLD', value: 0 } }, 'Vendido em 01/11/2026'],
    ] as const)('frase por origem (%#)', (over, text) => {
        expect(describeValuation(asset(over as Partial<RealAsset>)).text).toBe(text);
    });
});

describe('buildTotals', () => {
    it('troca a carteira ativa pelo valor ao vivo e soma as demais pelo snapshot', () => {
        expect(buildTotals(summary(), { walletId: 'w1', equity: 103000.456 })).toEqual({
            investments: 153000.46, realAssets: 600000, total: 753000.46, usesSnapshot: true,
        });
    });

    it('carteira ativa sem valor ao vivo cai no snapshot', () => {
        expect(buildTotals(summary(), { walletId: 'w1', equity: undefined }).investments).toBe(150000);
    });

    it('só carteira ativa ao vivo: nada vem de snapshot', () => {
        const one = summary({ investments: { total: 0, wallets: [{ id: 'w1', name: 'P', equity: null, date: null }] } });
        expect(buildTotals(one, { walletId: 'w1', equity: 10 })).toMatchObject({ investments: 10, usesSnapshot: false });
    });

    it('carteira ativa fora da lista (demo) ainda entra', () => {
        expect(buildTotals(undefined, { walletId: undefined, equity: 5000 })).toMatchObject({ investments: 5000, total: 5000 });
    });

    it('sem resumo é tudo zero', () => {
        expect(buildTotals(undefined)).toEqual({ investments: 0, realAssets: 0, total: 0, usesSnapshot: false });
    });
});

describe('buildComposition', () => {
    it('só fatias com valor, na ordem da legenda, somando 100%', () => {
        const slices = buildComposition(summary(), buildTotals(summary()));
        expect(slices.map((s) => s.key)).toEqual(['INVESTMENTS', 'IMOVEL', 'VEICULO']);
        expect(slices.reduce((a, s) => a + s.pct, 0)).toBeCloseTo(100, 10);
        expect(slices[0].pct).toBeCloseTo(20, 10);
    });

    it('tudo zero não divide por zero', () => {
        expect(buildComposition(undefined, buildTotals(undefined))).toEqual([]);
    });
});

describe('formulário', () => {
    const today = '2026-12-04';

    it('veículo começa com depreciação de 10%; imóvel com IPCA', () => {
        expect(emptyForm('VEICULO')).toMatchObject({ valuationMethod: 'DEPRECIATION', depreciationPctYear: '10' });
        expect(emptyForm()).toMatchObject({ valuationMethod: 'INDEX', indexSeries: 'IPCA' });
    });

    it('valida campos obrigatórios, datas e faixa da depreciação', () => {
        expect(validateForm(emptyForm(), today)).toEqual({
            name: 'Dê um nome ao bem', acquisitionDate: 'Informe a data de compra', acquisitionValue: 'Informe o valor pago',
        });
        const bad = { ...emptyForm('VEICULO'), name: 'Carro', acquisitionDate: '2026-12-05', acquisitionValue: '1,00', depreciationPctYear: '60' };
        expect(validateForm(bad, today)).toEqual({
            acquisitionDate: 'A compra não pode estar no futuro', depreciationPctYear: 'Use de 0 a 50% ao ano',
        });
        const sold = { ...emptyForm(), name: 'C', acquisitionDate: '2026-01-01', acquisitionValue: '1,00', sold: true, soldAt: '2025-01-01' };
        expect(validateForm(sold, today)).toEqual({ soldAt: 'A venda precisa estar entre a compra e hoje' });
    });

    it('payload zera o parâmetro de outro método; criação não manda venda', () => {
        const form = { ...emptyForm(), name: ' Casa ', acquisitionDate: '2026-01-01', acquisitionValue: '450.000,50' };
        expect(formToPayload(form, { isEdit: false })).toEqual({
            kind: 'IMOVEL', name: 'Casa', acquisitionDate: '2026-01-01', acquisitionValue: 450000.5,
            valuationMethod: 'INDEX', indexSeries: 'IPCA', depreciationPctYear: null,
        });
    });

    it('edição ida e volta preserva os dados e desfaz a venda com nulos', () => {
        const form = assetToForm(asset({ soldAt: '2026-11-01', soldValue: 530000 }));
        expect(form).toMatchObject({ acquisitionValue: '500.000,00', sold: true, soldValue: '530.000,00' });
        expect(formToPayload(form, { isEdit: true })).toMatchObject({ soldAt: '2026-11-01', soldValue: 530000 });
        expect(formToPayload({ ...form, sold: false }, { isEdit: true })).toMatchObject({ soldAt: null, soldValue: null });
    });
});
