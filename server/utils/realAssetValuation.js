/**
 * Valor estimado de um bem físico numa data — lógica pura, sem banco.
 *
 * Um caminho só para o valor de hoje e para qualquer data passada (a lição da
 * regra 9: dois caminhos divergem). Todo valor aqui é ESTIMADO; a tela diz isso.
 *
 * Base: a atualização manual mais recente com data ≤ a data avaliada; sem
 * nenhuma, o valor de aquisição. Cada método parte dessa base:
 *   - MANUAL        → a própria base.
 *   - DEPRECIATION  → base × (1 − taxa)^anos, composto, piso 0.
 *   - INDEX         → base × Π(1 + variação mensal) dos meses SEGUINTES ao da
 *                     base (o mês da compra já está no preço pago) até o último
 *                     mês fechado antes da data avaliada.
 *
 * Fail-closed (regra 13): mês sem índice INTERROMPE a correção — nunca se pula o
 * buraco nem se projeta. O valor fica no último mês aplicado e sai `stale` se
 * esse mês está atrás do esperado. Nada de taxa default.
 */
import { safeCurrency } from './mathUtils.js';
import { toDateKey } from './dateUtils.js';

const MS_PER_YEAR = 365.25 * 24 * 60 * 60 * 1000;
// IPCA de outubro sai por volta de 10/11: em 04/12 o mês esperado é outubro,
// dois meses antes do corrente. Atrás disso, o valor está defasado.
const EXPECTED_INDEX_LAG_MONTHS = 2;

/** 'YYYY-MM' de uma chave 'YYYY-MM-DD'. */
export const monthOfKey = (dateKey) => dateKey.slice(0, 7);

/** Soma `delta` meses a uma chave 'YYYY-MM'. */
export const shiftMonth = (monthKey, delta) => {
    const [y, m] = monthKey.split('-').map(Number);
    const total = y * 12 + (m - 1) + delta;
    const year = Math.floor(total / 12);
    const month = (total % 12) + 1;
    return `${year}-${String(month).padStart(2, '0')}`;
};

/** Atualização manual mais recente com data ≤ `asOfKey`, ou a aquisição. */
export const resolveValuationBase = (asset, asOfKey) => {
    let best = null;
    for (const entry of asset.manualValuations || []) {
        const key = toDateKey(entry?.date);
        if (!key || key > asOfKey || !Number.isFinite(Number(entry.value))) continue;
        if (!best || key >= best.dateKey) best = { dateKey: key, value: Number(entry.value), manual: true };
    }
    return best || { dateKey: toDateKey(asset.acquisitionDate), value: Number(asset.acquisitionValue), manual: false };
};

/**
 * Fator acumulado do índice entre o mês seguinte a `baseMonth` e o último mês
 * fechado antes de `asOfMonth`, parando no primeiro mês sem dado.
 */
export const accumulateIndex = (monthlyPct, baseMonth, asOfMonth) => {
    const lastClosed = shiftMonth(asOfMonth, -1);
    let factor = 1;
    let through = null;
    for (let month = shiftMonth(baseMonth, 1); month <= lastClosed; month = shiftMonth(month, 1)) {
        const pct = monthlyPct?.get(month);
        if (!Number.isFinite(pct)) break;
        factor *= 1 + pct / 100;
        through = month;
    }
    const expected = shiftMonth(asOfMonth, -EXPECTED_INDEX_LAG_MONTHS);
    const firstNeeded = shiftMonth(baseMonth, 1);
    const stale = firstNeeded <= expected && (through === null || through < expected);
    return { factor, through, stale };
};

const depreciate = (base, ratePct, asOfKey) => {
    const years = Math.max(0, (Date.parse(asOfKey) - Date.parse(base.dateKey)) / MS_PER_YEAR);
    const rate = Math.min(Math.max(Number(ratePct) || 0, 0), 100) / 100;
    return Math.max(0, base.value * (1 - rate) ** years);
};

const applyMethod = (asset, base, asOfKey, indexes) => {
    if (asset.valuationMethod === 'DEPRECIATION') {
        return { value: depreciate(base, asset.depreciationPctYear, asOfKey), source: 'DEPRECIATION', stale: false };
    }
    if (asset.valuationMethod === 'INDEX') {
        const series = indexes?.[asset.indexSeries];
        const { factor, through, stale } = accumulateIndex(series, monthOfKey(base.dateKey), monthOfKey(asOfKey));
        return { value: base.value * factor, source: 'INDEX', indexThrough: through, stale };
    }
    return { value: base.value, source: base.manual ? 'MANUAL' : 'ACQUISITION', stale: false };
};

/**
 * Valor estimado de `asset` em `asOf`.
 *
 * @param {object} asset  documento RealAsset (lean)
 * @param {Date|string} asOf
 * @param {{ indexes?: Record<string, Map<string, number>> }} ctx  variação % mensal por série
 * @returns {{ value: number|null, source: string, baseDate: string|null, baseValue: number|null,
 *            indexThrough: string|null, stale: boolean }}
 */
export const valueRealAssetAt = (asset, asOf, { indexes } = {}) => {
    const asOfKey = toDateKey(asOf);
    const acquisitionKey = toDateKey(asset?.acquisitionDate);
    const empty = { baseDate: null, baseValue: null, indexThrough: null, stale: false };
    if (!asOfKey || !acquisitionKey || asOfKey < acquisitionKey) {
        return { ...empty, value: null, source: 'NOT_OWNED' };
    }
    const soldKey = toDateKey(asset.soldAt);
    if (soldKey && soldKey <= asOfKey) {
        return { ...empty, value: 0, source: 'SOLD' };
    }
    const base = resolveValuationBase(asset, asOfKey);
    const result = applyMethod(asset, base, asOfKey, indexes);
    return {
        value: safeCurrency(result.value),
        source: result.source,
        baseDate: base.dateKey,
        baseValue: safeCurrency(base.value),
        indexThrough: result.indexThrough ?? null,
        stale: result.stale,
    };
};
