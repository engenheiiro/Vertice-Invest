import type { RealAssetOverview } from '../services/realAssets';

/**
 * Bens fictícios do modo demonstração. A tela lê daqui e não chama a API — o
 * token do tour é o da conta real (ver `useDemoGuard`). Sem carteiras na lista:
 * os investimentos entram pelo KPI ao vivo da carteira demo.
 */
export const DEMO_REAL_ASSET_OVERVIEW: RealAssetOverview = {
    assets: [
        {
            id: 'demo-casa',
            kind: 'IMOVEL',
            name: 'Apartamento',
            acquisitionDate: '2021-03-15',
            acquisitionValue: 420000,
            valuationMethod: 'INDEX',
            indexSeries: 'IPCA',
            depreciationPctYear: null,
            manualValuations: [],
            soldAt: null,
            soldValue: null,
            valuation: { value: 548730.12, source: 'INDEX', baseDate: '2021-03-15', baseValue: 420000, indexThrough: '2026-10', stale: false },
            gain: 128730.12,
            gainPct: 30.65,
        },
        {
            id: 'demo-carro',
            kind: 'VEICULO',
            name: 'Carro',
            acquisitionDate: '2023-08-01',
            acquisitionValue: 98000,
            valuationMethod: 'DEPRECIATION',
            indexSeries: null,
            depreciationPctYear: 10,
            manualValuations: [],
            soldAt: null,
            soldValue: null,
            valuation: { value: 70842.4, source: 'DEPRECIATION', baseDate: '2023-08-01', baseValue: 98000, indexThrough: null, stale: false },
            gain: -27157.6,
            gainPct: -27.71,
        },
    ],
    summary: {
        realAssets: { total: 619572.52, byKind: { IMOVEL: 548730.12, VEICULO: 70842.4 }, count: 2, staleCount: 0 },
        investments: { total: 0, wallets: [] },
        total: 619572.52,
    },
};
