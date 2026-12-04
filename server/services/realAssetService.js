/**
 * Patrimônio real: CRUD dos bens físicos e o Patrimônio Total.
 *
 * Toda consulta filtra por `{ _id, user }`: bem de outro usuário é 404, nunca
 * 403 (não confirma que o id existe). O valor exibido sai sempre de
 * `valueRealAssetAt` — o mesmo caminho para hoje e para o histórico.
 */
import mongoose from 'mongoose';
import RealAsset, { MAX_MANUAL_VALUATIONS } from '../models/RealAsset.js';
import Wallet from '../models/Wallet.js';
import WalletSnapshot from '../models/WalletSnapshot.js';
import { valueRealAssetAt, monthOfKey } from '../utils/realAssetValuation.js';
import { loadMonthlyIndexes } from './economicIndexMonthlyService.js';
import { brazilDateKey, parseCalendarDate, toDateKey } from '../utils/dateUtils.js';
import { safeAdd, safeCurrency, safeSub, calculatePercent } from '../utils/mathUtils.js';

export const MAX_REAL_ASSETS_PER_USER = 50;

export class RealAssetError extends Error {
    constructor(message, statusCode = 400) {
        super(message);
        this.statusCode = statusCode;
    }
}

const EDITABLE = ['kind', 'name', 'acquisitionDate', 'acquisitionValue', 'valuationMethod',
    'indexSeries', 'depreciationPctYear', 'soldAt', 'soldValue'];
const DATE_FIELDS = new Set(['acquisitionDate', 'soldAt']);

const notFound = () => new RealAssetError('Bem não encontrado.', 404);

const toDateOrNull = (value, label) => {
    if (value === null) return null;
    const parsed = parseCalendarDate(value);
    if (!parsed) throw new RealAssetError(`${label} inválida.`);
    return parsed;
};

/** Zera parâmetros que não pertencem ao método e exige os que pertencem. */
const normalizeMethod = (doc) => {
    if (doc.valuationMethod !== 'INDEX') doc.indexSeries = null;
    if (doc.valuationMethod !== 'DEPRECIATION') doc.depreciationPctYear = null;
    if (doc.valuationMethod === 'INDEX' && !doc.indexSeries) {
        throw new RealAssetError('Escolha o índice (IPCA ou IGP-M).');
    }
    if (doc.valuationMethod === 'DEPRECIATION' && !(Number(doc.depreciationPctYear) >= 0)) {
        throw new RealAssetError('Informe a depreciação ao ano.');
    }
};

/** Datas coerentes: nada no futuro; venda e reavaliações não antes da compra. */
const assertDates = (doc, todayKey) => {
    const acquired = toDateKey(doc.acquisitionDate);
    if (acquired > todayKey) throw new RealAssetError('A data de compra não pode estar no futuro.');
    const sold = toDateKey(doc.soldAt);
    if (sold && (sold < acquired || sold > todayKey)) {
        throw new RealAssetError('A data de venda precisa estar entre a compra e hoje.');
    }
    if (!sold) doc.soldValue = null;
    const earliestManual = (doc.manualValuations || []).map((v) => toDateKey(v.date)).sort()[0];
    if (earliestManual && earliestManual < acquired) {
        throw new RealAssetError('Já há atualização de valor anterior a essa data de compra.');
    }
};

const pickFields = (body) => {
    const out = {};
    for (const field of EDITABLE) {
        if (body[field] === undefined) continue;
        out[field] = DATE_FIELDS.has(field)
            ? toDateOrNull(body[field], field === 'soldAt' ? 'Data de venda' : 'Data de compra')
            : body[field];
    }
    if (out.acquisitionValue !== undefined) out.acquisitionValue = safeCurrency(out.acquisitionValue);
    if (out.soldValue != null) out.soldValue = safeCurrency(out.soldValue);
    return out;
};

/** Visão de um bem para a API: dados + valor estimado de hoje + ganho desde a compra. */
export const toRealAssetView = (asset, valuation) => {
    const value = valuation.value ?? 0;
    return {
        id: String(asset._id),
        kind: asset.kind,
        name: asset.name,
        acquisitionDate: toDateKey(asset.acquisitionDate),
        acquisitionValue: asset.acquisitionValue,
        valuationMethod: asset.valuationMethod,
        indexSeries: asset.indexSeries ?? null,
        depreciationPctYear: asset.depreciationPctYear ?? null,
        manualValuations: (asset.manualValuations || [])
            .map((v) => ({ date: toDateKey(v.date), value: v.value }))
            .sort((a, b) => a.date.localeCompare(b.date)),
        soldAt: toDateKey(asset.soldAt),
        soldValue: asset.soldValue ?? null,
        valuation,
        gain: valuation.source === 'SOLD' ? null : safeSub(value, asset.acquisitionValue),
        gainPct: valuation.source === 'SOLD' ? null : calculatePercent(value, asset.acquisitionValue),
    };
};

const loadIndexesFor = async (assets) => {
    const indexed = assets.filter((a) => a.valuationMethod === 'INDEX' && a.indexSeries);
    if (indexed.length === 0) return {};
    const firstMonth = indexed.map((a) => monthOfKey(toDateKey(a.acquisitionDate))).sort()[0];
    return loadMonthlyIndexes(indexed.map((a) => a.indexSeries), firstMonth);
};

const valueAll = async (assets, asOfKey) => {
    const indexes = await loadIndexesFor(assets);
    return assets.map((asset) => toRealAssetView(asset, valueRealAssetAt(asset, asOfKey, { indexes })));
};

export const listRealAssets = async (userId, now = new Date()) => {
    const assets = await RealAsset.find({ user: userId }).sort({ createdAt: -1 }).lean();
    return valueAll(assets, brazilDateKey(now));
};

const viewOne = async (doc, now) => (await valueAll([doc.toObject ? doc.toObject() : doc], brazilDateKey(now)))[0];

export const createRealAsset = async (userId, body, now = new Date()) => {
    const count = await RealAsset.countDocuments({ user: userId });
    if (count >= MAX_REAL_ASSETS_PER_USER) {
        throw new RealAssetError(`Limite de ${MAX_REAL_ASSETS_PER_USER} bens atingido.`, 409);
    }
    const doc = { user: userId, manualValuations: [], soldAt: null, ...pickFields(body) };
    normalizeMethod(doc);
    assertDates(doc, brazilDateKey(now));
    return viewOne(await RealAsset.create(doc), now);
};

const findOwned = async (userId, id) => {
    if (!mongoose.isValidObjectId(id)) throw notFound();
    const doc = await RealAsset.findOne({ _id: id, user: userId });
    if (!doc) throw notFound();
    return doc;
};

export const updateRealAsset = async (userId, id, body, now = new Date()) => {
    const doc = await findOwned(userId, id);
    const merged = { ...doc.toObject(), ...pickFields(body) };
    normalizeMethod(merged);
    assertDates(merged, brazilDateKey(now));
    for (const field of EDITABLE) doc.set(field, merged[field] ?? null);
    await doc.save();
    return viewOne(doc, now);
};

export const addManualValuation = async (userId, id, { date, value }, now = new Date()) => {
    const doc = await findOwned(userId, id);
    const parsed = toDateOrNull(date, 'Data');
    const key = toDateKey(parsed);
    if (key > brazilDateKey(now) || key < toDateKey(doc.acquisitionDate)) {
        throw new RealAssetError('A data precisa estar entre a compra e hoje.');
    }
    // Mesma data substitui a anterior: uma avaliação por dia.
    const kept = (doc.manualValuations || []).filter((v) => toDateKey(v.date) !== key);
    if (kept.length >= MAX_MANUAL_VALUATIONS) throw new RealAssetError('Limite de atualizações deste bem atingido.', 409);
    doc.manualValuations = [...kept, { date: parsed, value: safeCurrency(value) }];
    await doc.save();
    return viewOne(doc, now);
};

export const deleteRealAsset = async (userId, id) => {
    if (!mongoose.isValidObjectId(id)) throw notFound();
    const res = await RealAsset.deleteOne({ _id: id, user: userId });
    if (!res?.deletedCount) throw notFound();
};

/** Último snapshot de cada carteira do usuário (fechamento mais recente). */
const loadWalletEquities = async (userId) => {
    const [wallets, latest] = await Promise.all([
        Wallet.find({ user: userId }).select('name').lean(),
        WalletSnapshot.aggregate([
            { $match: { user: new mongoose.Types.ObjectId(String(userId)) } },
            { $sort: { date: -1 } },
            { $group: { _id: '$wallet', equity: { $first: '$totalEquity' }, date: { $first: '$date' } } },
        ]),
    ]);
    const byWallet = new Map(latest.map((row) => [String(row._id), row]));
    return wallets.map((w) => {
        const snap = byWallet.get(String(w._id));
        return { id: String(w._id), name: w.name, equity: snap ? safeCurrency(snap.equity) : null, date: toDateKey(snap?.date) };
    });
};

const summarizeAssets = (views) => {
    const byKind = {};
    let total = 0;
    let count = 0;
    let staleCount = 0;
    for (const view of views) {
        const value = view.valuation.value;
        if (!(value > 0)) continue;
        byKind[view.kind] = safeAdd(byKind[view.kind] || 0, value);
        total = safeAdd(total, value);
        count += 1;
        if (view.valuation.stale) staleCount += 1;
    }
    return { total: safeCurrency(total), byKind, count, staleCount };
};

/**
 * Bens com valor de hoje + Patrimônio Total = investimentos (último snapshot de
 * cada carteira) + bens. A tela troca o valor da carteira ATIVA pelo KPI ao vivo
 * que ela já tem. Uma ida só serve a página e o card do Dashboard.
 */
export const getOverview = async (userId, now = new Date()) => {
    const [assets, wallets] = await Promise.all([listRealAssets(userId, now), loadWalletEquities(userId)]);
    const realAssets = summarizeAssets(assets);
    const investmentsTotal = wallets.reduce((acc, w) => safeAdd(acc, w.equity ?? 0), 0);
    return {
        assets,
        summary: {
            realAssets,
            investments: { total: safeCurrency(investmentsTotal), wallets },
            total: safeCurrency(safeAdd(investmentsTotal, realAssets.total)),
        },
    };
};
