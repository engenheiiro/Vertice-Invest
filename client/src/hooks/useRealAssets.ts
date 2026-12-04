import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { useDemo } from '../contexts/DemoContext';
import { useWallet } from '../contexts/WalletContext';
import { realAssetsService, type RealAssetPayload } from '../services/realAssets';
import { DEMO_REAL_ASSET_OVERVIEW } from '../data/DEMO_REAL_ASSETS';
import { STALE_TIME } from '../config/queryConfig';
import { buildComposition, buildTotals } from '../utils/realAssetView';

/**
 * Bens físicos + Patrimônio Total. Uma query serve a página e o card do
 * Dashboard. No demo, nenhuma leitura sai (dados de `DEMO_REAL_ASSETS`) e as
 * mutações ficam a cargo do `useDemoGuard` de quem chama.
 */
export const useRealAssets = () => {
    const { user } = useAuth();
    const { isDemoMode } = useDemo();
    const { kpis, isLoading: isWalletLoading, activeWalletId } = useWallet();
    const queryClient = useQueryClient();
    const queryKey = ['realAssets', user?.id];

    const query = useQuery({
        queryKey,
        queryFn: () => realAssetsService.getOverview(),
        enabled: Boolean(user?.id) && !isDemoMode,
        staleTime: STALE_TIME.MEDIUM,
    });

    const overview = isDemoMode ? DEMO_REAL_ASSET_OVERVIEW : query.data;
    const liveEquity = isWalletLoading ? undefined : kpis.totalEquity;

    const totals = useMemo(
        () => buildTotals(overview?.summary, { walletId: activeWalletId, equity: liveEquity }),
        [overview, activeWalletId, liveEquity],
    );
    const composition = useMemo(() => buildComposition(overview?.summary, totals), [overview, totals]);

    const invalidate = () => queryClient.invalidateQueries({ queryKey: ['realAssets'] });
    const create = useMutation({ mutationFn: (data: RealAssetPayload) => realAssetsService.create(data), onSuccess: invalidate });
    const update = useMutation({
        mutationFn: ({ id, data }: { id: string; data: RealAssetPayload }) => realAssetsService.update(id, data),
        onSuccess: invalidate,
    });
    const addValuation = useMutation({
        mutationFn: ({ id, date, value }: { id: string; date: string; value: number }) => realAssetsService.addValuation(id, { date, value }),
        onSuccess: invalidate,
    });
    const remove = useMutation({ mutationFn: (id: string) => realAssetsService.remove(id), onSuccess: invalidate });

    return {
        assets: overview?.assets ?? [],
        summary: overview?.summary,
        totals,
        composition,
        isLoading: !isDemoMode && query.isPending && Boolean(user?.id),
        isError: !isDemoMode && query.isError,
        refetch: query.refetch,
        create,
        update,
        addValuation,
        remove,
    };
};
