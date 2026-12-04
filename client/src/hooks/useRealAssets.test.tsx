import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { useDemo } from '../contexts/DemoContext';
import { useWallet } from '../contexts/WalletContext';
import { realAssetsService, type RealAssetOverview } from '../services/realAssets';
import { DEMO_REAL_ASSET_OVERVIEW } from '../data/DEMO_REAL_ASSETS';
import { useRealAssets } from './useRealAssets';

vi.mock('../contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../contexts/DemoContext', () => ({ useDemo: vi.fn() }));
vi.mock('../contexts/WalletContext', () => ({ useWallet: vi.fn() }));
vi.mock('../services/realAssets', () => ({
    realAssetsService: { getOverview: vi.fn(), create: vi.fn(), update: vi.fn(), addValuation: vi.fn(), remove: vi.fn() },
}));

const overview: RealAssetOverview = {
    assets: [],
    summary: {
        realAssets: { total: 300000, byKind: { IMOVEL: 300000 }, count: 1, staleCount: 0 },
        investments: { total: 50000, wallets: [{ id: 'w1', name: 'Principal', equity: 50000, date: '2026-12-03' }] },
        total: 350000,
    },
};

let client: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

const setup = ({ demo = false, user = { id: 'u1' } as { id: string } | null, walletLoading = false } = {}) => {
    vi.mocked(useAuth).mockReturnValue({ user } as unknown as ReturnType<typeof useAuth>);
    vi.mocked(useDemo).mockReturnValue({ isDemoMode: demo } as unknown as ReturnType<typeof useDemo>);
    vi.mocked(useWallet).mockReturnValue({
        kpis: { totalEquity: 52000 }, isLoading: walletLoading, activeWalletId: 'w1',
    } as unknown as ReturnType<typeof useWallet>);
};

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.mocked(realAssetsService.getOverview).mockResolvedValue(overview);
});

afterEach(() => vi.clearAllMocks());

describe('useRealAssets', () => {
    it('lê o resumo e troca a carteira ativa pelo valor ao vivo', async () => {
        setup();
        const { result } = renderHook(() => useRealAssets(), { wrapper });
        expect(result.current.isLoading).toBe(true);
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.totals).toEqual({ investments: 52000, realAssets: 300000, total: 352000, usesSnapshot: false });
        expect(result.current.composition.map((s) => s.key)).toEqual(['INVESTMENTS', 'IMOVEL']);
        expect(result.current.isError).toBe(false);
    });

    it('carteira carregando: usa o snapshot, não um zero', async () => {
        setup({ walletLoading: true });
        const { result } = renderHook(() => useRealAssets(), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.totals.investments).toBe(50000);
    });

    it('demo não chama a API e devolve os bens fictícios', () => {
        setup({ demo: true });
        const { result } = renderHook(() => useRealAssets(), { wrapper });
        expect(realAssetsService.getOverview).not.toHaveBeenCalled();
        expect(result.current.assets).toBe(DEMO_REAL_ASSET_OVERVIEW.assets);
        expect(result.current.isLoading).toBe(false);
        expect(result.current.totals.investments).toBe(52000);
    });

    it('sem usuário não busca', () => {
        setup({ user: null });
        const { result } = renderHook(() => useRealAssets(), { wrapper });
        expect(realAssetsService.getOverview).not.toHaveBeenCalled();
        expect(result.current.isLoading).toBe(false);
    });

    it('cada mutação chama o serviço e recarrega o resumo', async () => {
        setup();
        vi.mocked(realAssetsService.create).mockResolvedValue({} as never);
        vi.mocked(realAssetsService.update).mockResolvedValue({} as never);
        vi.mocked(realAssetsService.addValuation).mockResolvedValue({} as never);
        vi.mocked(realAssetsService.remove).mockResolvedValue(undefined);
        const { result } = renderHook(() => useRealAssets(), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));

        await act(() => result.current.create.mutateAsync({ name: 'Casa' }));
        await act(() => result.current.update.mutateAsync({ id: 'r1', data: { name: 'Casa 2' } }));
        await act(() => result.current.addValuation.mutateAsync({ id: 'r1', date: '2026-06-01', value: 10 }));
        await act(() => result.current.remove.mutateAsync('r1'));

        expect(realAssetsService.create).toHaveBeenCalledWith({ name: 'Casa' });
        expect(realAssetsService.update).toHaveBeenCalledWith('r1', { name: 'Casa 2' });
        expect(realAssetsService.addValuation).toHaveBeenCalledWith('r1', { date: '2026-06-01', value: 10 });
        expect(realAssetsService.remove).toHaveBeenCalledWith('r1');
        await waitFor(() => expect(realAssetsService.getOverview).toHaveBeenCalledTimes(5));
    });

    it('falha de leitura vira isError', async () => {
        setup();
        vi.mocked(realAssetsService.getOverview).mockRejectedValue(new Error('x'));
        const { result } = renderHook(() => useRealAssets(), { wrapper });
        await waitFor(() => expect(result.current.isError).toBe(true));
    });
});
