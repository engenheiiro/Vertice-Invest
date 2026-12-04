import type {
    RealAsset,
    RealAssetIndex,
    RealAssetKind,
    RealAssetMethod,
    RealAssetPayload,
    RealAssetSummary,
} from '../services/realAssets';
import { formatCalendarDate } from './format';
import { parseCurrencyToFloat } from './assetTransaction';

/**
 * Lógica da tela de Patrimônio real, sem React: rótulos, totais com a carteira
 * ao vivo, composição e o formulário de bem (estado → payload, validação).
 */

export const KIND_LABEL: Record<RealAssetKind, string> = {
    IMOVEL: 'Imóvel',
    VEICULO: 'Veículo',
    TERRENO: 'Terreno',
    OUTRO: 'Outro bem',
};

export const KIND_ORDER: RealAssetKind[] = ['IMOVEL', 'VEICULO', 'TERRENO', 'OUTRO'];

export const INDEX_LABEL: Record<RealAssetIndex, string> = { IPCA: 'IPCA', IGPM: 'IGP-M' };

/** Depreciação sugerida ao trocar o tipo — só um ponto de partida editável. */
export const SUGGESTED_DEPRECIATION: Record<RealAssetKind, number> = { IMOVEL: 0, VEICULO: 10, TERRENO: 0, OUTRO: 10 };

/** Hoje no calendário de Brasília, 'YYYY-MM-DD' (o servidor confere pela mesma régua). */
export const brazilToday = (now: Date = new Date()): string =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(now);

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** '2026-10' → 'out/2026'. */
export const monthLabel = (month: string | null): string => {
    const match = /^(\d{4})-(\d{2})$/.exec(month ?? '');
    if (!match) return '';
    return `${MONTHS[Number(match[2]) - 1]}/${match[1]}`;
};

export interface ValuationNote {
    text: string;
    tone: 'neutral' | 'warn';
}

/** Como o valor exibido foi obtido, numa frase curta para o card. */
export const describeValuation = (asset: RealAsset): ValuationNote => {
    const v = asset.valuation;
    if (v.source === 'SOLD') return { text: `Vendido em ${formatCalendarDate(asset.soldAt)}`, tone: 'neutral' };
    if (v.source === 'INDEX') {
        const index = INDEX_LABEL[asset.indexSeries ?? 'IPCA'];
        if (!v.indexThrough) {
            return { text: `Aguardando o ${index} publicado — valor de ${formatCalendarDate(v.baseDate)}`, tone: v.stale ? 'warn' : 'neutral' };
        }
        const text = `Corrigido pelo ${index} até ${monthLabel(v.indexThrough)}`;
        return v.stale ? { text: `${text} — índice atrasado`, tone: 'warn' } : { text, tone: 'neutral' };
    }
    if (v.source === 'DEPRECIATION') {
        return { text: `Depreciação de ${(asset.depreciationPctYear ?? 0).toLocaleString('pt-BR')}% ao ano`, tone: 'neutral' };
    }
    if (v.source === 'MANUAL') return { text: `Atualizado por você em ${formatCalendarDate(v.baseDate)}`, tone: 'neutral' };
    return { text: 'Valor de compra', tone: 'neutral' };
};

export interface PatrimonyTotals {
    investments: number;
    realAssets: number;
    total: number;
    /** Quanto dos investimentos é fechamento de snapshot (não ao vivo). */
    usesSnapshot: boolean;
}

/**
 * Patrimônio Total com a carteira ATIVA ao vivo: o servidor manda o último
 * snapshot de cada carteira; a ativa é trocada pelo KPI que a tela já tem.
 */
export const buildTotals = (
    summary: RealAssetSummary | undefined,
    live?: { walletId: string | undefined; equity: number | null | undefined },
): PatrimonyTotals => {
    const wallets = summary?.investments.wallets ?? [];
    const liveEquity = live && Number.isFinite(live.equity) ? Number(live.equity) : null;
    let investments = 0;
    let usesSnapshot = false;
    let liveCounted = false;
    for (const wallet of wallets) {
        if (liveEquity !== null && wallet.id === live?.walletId) {
            investments += liveEquity;
            liveCounted = true;
        } else if (wallet.equity !== null) {
            investments += wallet.equity;
            usesSnapshot = true;
        }
    }
    // A carteira ativa sempre conta, mesmo fora da lista (demo, ou criada agora).
    if (liveEquity !== null && !liveCounted) investments += liveEquity;
    const realAssets = summary?.realAssets.total ?? 0;
    const round = (n: number) => Math.round(n * 100) / 100;
    return { investments: round(investments), realAssets: round(realAssets), total: round(investments + realAssets), usesSnapshot };
};

export interface CompositionSlice {
    key: 'INVESTMENTS' | RealAssetKind;
    label: string;
    value: number;
    pct: number;
}

/** Fatias da barra de composição (só as com valor), na ordem fixa da legenda. */
export const buildComposition = (summary: RealAssetSummary | undefined, totals: PatrimonyTotals): CompositionSlice[] => {
    const raw: Array<Omit<CompositionSlice, 'pct'>> = [
        { key: 'INVESTMENTS', label: 'Investimentos', value: totals.investments },
        ...KIND_ORDER.map((kind) => ({ key: kind, label: KIND_LABEL[kind], value: summary?.realAssets.byKind[kind] ?? 0 })),
    ];
    const positive = raw.filter((s) => s.value > 0);
    const sum = positive.reduce((acc, s) => acc + s.value, 0);
    return positive.map((s) => ({ ...s, pct: sum > 0 ? (s.value / sum) * 100 : 0 }));
};

// ---------------------------------------------------------------- formulário

export interface RealAssetForm {
    kind: RealAssetKind;
    name: string;
    acquisitionDate: string;
    acquisitionValue: string;
    valuationMethod: RealAssetMethod;
    indexSeries: RealAssetIndex;
    depreciationPctYear: string;
    sold: boolean;
    soldAt: string;
    soldValue: string;
}

export type RealAssetFormErrors = Partial<Record<keyof RealAssetForm, string>>;

const toBrl = (n: number | null | undefined) =>
    Number.isFinite(n) ? Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';

export const emptyForm = (kind: RealAssetKind = 'IMOVEL'): RealAssetForm => ({
    kind,
    name: '',
    acquisitionDate: '',
    acquisitionValue: '',
    valuationMethod: kind === 'VEICULO' ? 'DEPRECIATION' : 'INDEX',
    indexSeries: 'IPCA',
    depreciationPctYear: String(SUGGESTED_DEPRECIATION[kind]),
    sold: false,
    soldAt: '',
    soldValue: '',
});

export const assetToForm = (asset: RealAsset): RealAssetForm => ({
    kind: asset.kind,
    name: asset.name,
    acquisitionDate: asset.acquisitionDate,
    acquisitionValue: toBrl(asset.acquisitionValue),
    valuationMethod: asset.valuationMethod,
    indexSeries: asset.indexSeries ?? 'IPCA',
    depreciationPctYear: String(asset.depreciationPctYear ?? SUGGESTED_DEPRECIATION[asset.kind]),
    sold: Boolean(asset.soldAt),
    soldAt: asset.soldAt ?? '',
    soldValue: toBrl(asset.soldValue),
});

const parsePct = (value: string) => Number(String(value).replace(',', '.'));

/** Erros por campo; objeto vazio = pode enviar. `today` é 'YYYY-MM-DD'. */
export const validateForm = (form: RealAssetForm, today: string): RealAssetFormErrors => {
    const errors: RealAssetFormErrors = {};
    if (!form.name.trim()) errors.name = 'Dê um nome ao bem';
    if (!form.acquisitionDate) errors.acquisitionDate = 'Informe a data de compra';
    else if (form.acquisitionDate > today) errors.acquisitionDate = 'A compra não pode estar no futuro';
    if (!(parseCurrencyToFloat(form.acquisitionValue) > 0)) errors.acquisitionValue = 'Informe o valor pago';
    if (form.valuationMethod === 'DEPRECIATION') {
        const pct = parsePct(form.depreciationPctYear);
        if (!Number.isFinite(pct) || pct < 0 || pct > 50) errors.depreciationPctYear = 'Use de 0 a 50% ao ano';
    }
    if (form.sold) {
        if (!form.soldAt) errors.soldAt = 'Informe a data de venda';
        else if (form.soldAt > today || (form.acquisitionDate && form.soldAt < form.acquisitionDate)) {
            errors.soldAt = 'A venda precisa estar entre a compra e hoje';
        }
    }
    return errors;
};

/** Estado do formulário → corpo da API. Parâmetro de outro método vai nulo. */
export const formToPayload = (form: RealAssetForm, { isEdit }: { isEdit: boolean }): RealAssetPayload => {
    const payload: RealAssetPayload = {
        kind: form.kind,
        name: form.name.trim(),
        acquisitionDate: form.acquisitionDate,
        acquisitionValue: parseCurrencyToFloat(form.acquisitionValue),
        valuationMethod: form.valuationMethod,
        indexSeries: form.valuationMethod === 'INDEX' ? form.indexSeries : null,
        depreciationPctYear: form.valuationMethod === 'DEPRECIATION' ? parsePct(form.depreciationPctYear) : null,
    };
    if (isEdit) {
        const soldValue = parseCurrencyToFloat(form.soldValue);
        payload.soldAt = form.sold ? form.soldAt : null;
        payload.soldValue = form.sold && Number.isFinite(soldValue) ? soldValue : null;
    }
    return payload;
};
