import { authService } from './auth';

/** Bens físicos do usuário (Patrimônio real). Não pertencem a carteira nenhuma. */
export type RealAssetKind = 'IMOVEL' | 'VEICULO' | 'TERRENO' | 'OUTRO';
export type RealAssetMethod = 'MANUAL' | 'INDEX' | 'DEPRECIATION';
export type RealAssetIndex = 'IPCA' | 'IGPM';
export type ValuationSource = 'MANUAL' | 'ACQUISITION' | 'INDEX' | 'DEPRECIATION' | 'SOLD' | 'NOT_OWNED';

export interface RealAssetValuation {
    value: number | null;
    source: ValuationSource;
    baseDate: string | null;
    baseValue: number | null;
    /** Último mês de índice aplicado ('YYYY-MM'), só no método INDEX. */
    indexThrough: string | null;
    /** Índice atrás do mês esperado: o valor parou no último mês publicado. */
    stale: boolean;
}

export interface RealAsset {
    id: string;
    kind: RealAssetKind;
    name: string;
    acquisitionDate: string;
    acquisitionValue: number;
    valuationMethod: RealAssetMethod;
    indexSeries: RealAssetIndex | null;
    depreciationPctYear: number | null;
    manualValuations: Array<{ date: string; value: number }>;
    soldAt: string | null;
    soldValue: number | null;
    valuation: RealAssetValuation;
    gain: number | null;
    gainPct: number | null;
}

export interface WalletEquity {
    id: string;
    name: string;
    /** Fechamento do último snapshot; null em carteira ainda sem snapshot. */
    equity: number | null;
    date: string | null;
}

export interface RealAssetSummary {
    realAssets: { total: number; byKind: Partial<Record<RealAssetKind, number>>; count: number; staleCount: number };
    investments: { total: number; wallets: WalletEquity[] };
    total: number;
}

export interface RealAssetOverview {
    assets: RealAsset[];
    summary: RealAssetSummary;
}

export interface RealAssetPayload {
    kind?: RealAssetKind;
    name?: string;
    acquisitionDate?: string;
    acquisitionValue?: number;
    valuationMethod?: RealAssetMethod;
    indexSeries?: RealAssetIndex | null;
    depreciationPctYear?: number | null;
    soldAt?: string | null;
    soldValue?: number | null;
}

const send = async <T>(path: string, method: string, body: unknown, fallback: string): Promise<T> => {
    const response = await authService.api(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.message || fallback);
    }
    return response.status === 204 ? (undefined as T) : await response.json();
};

export const realAssetsService = {
    async getOverview(): Promise<RealAssetOverview> {
        return send('/api/real-assets', 'GET', undefined, 'Falha ao carregar o patrimônio');
    },
    async create(data: RealAssetPayload): Promise<RealAsset> {
        return send('/api/real-assets', 'POST', data, 'Falha ao cadastrar o bem');
    },
    async update(id: string, data: RealAssetPayload): Promise<RealAsset> {
        return send(`/api/real-assets/${encodeURIComponent(id)}`, 'PUT', data, 'Falha ao salvar o bem');
    },
    async addValuation(id: string, data: { date: string; value: number }): Promise<RealAsset> {
        return send(`/api/real-assets/${encodeURIComponent(id)}/valuations`, 'POST', data, 'Falha ao atualizar o valor');
    },
    async remove(id: string): Promise<void> {
        return send(`/api/real-assets/${encodeURIComponent(id)}`, 'DELETE', undefined, 'Falha ao excluir o bem');
    },
};
