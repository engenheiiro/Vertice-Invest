import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import { Patrimony } from './Patrimony';
import { useRealAssets } from '../hooks/useRealAssets';
import { useWallet } from '../contexts/WalletContext';
import { useToast } from '../contexts/ToastContext';
import { useDemoGuard } from '../hooks/useDemoGuard';
import { DEMO_REAL_ASSET_OVERVIEW } from '../data/DEMO_REAL_ASSETS';

vi.mock('../hooks/useRealAssets', () => ({ useRealAssets: vi.fn() }));
vi.mock('../contexts/WalletContext', () => ({ useWallet: vi.fn() }));
vi.mock('../contexts/ToastContext', () => ({ useToast: vi.fn() }));
vi.mock('../hooks/useDemoGuard', () => ({ useDemoGuard: vi.fn() }));
vi.mock('../components/dashboard/Header', () => ({ Header: () => null }));

const AXE_CONFIG = { rules: { 'color-contrast': { enabled: false } } };

const mutation = () => ({ mutate: vi.fn(), isPending: false });
let hook: ReturnType<typeof makeHook>;
const addToast = vi.fn();
const demoBlock = vi.fn(() => false);

const makeHook = (over = {}) => ({
    assets: DEMO_REAL_ASSET_OVERVIEW.assets,
    summary: DEMO_REAL_ASSET_OVERVIEW.summary,
    totals: { investments: 100000, realAssets: 619572.52, total: 719572.52, usesSnapshot: true },
    composition: [
        { key: 'INVESTMENTS' as const, label: 'Investimentos', value: 100000, pct: 13.9 },
        { key: 'IMOVEL' as const, label: 'Imóvel', value: 548730.12, pct: 76.3 },
    ],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    create: mutation(),
    update: mutation(),
    addValuation: mutation(),
    remove: mutation(),
    ...over,
});

const mount = (over = {}) => {
    hook = makeHook(over);
    vi.mocked(useRealAssets).mockReturnValue(hook as unknown as ReturnType<typeof useRealAssets>);
    return render(<Patrimony />);
};

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T15:00:00Z'));
    vi.mocked(useWallet).mockReturnValue({ isPrivacyMode: false } as unknown as ReturnType<typeof useWallet>);
    vi.mocked(useToast).mockReturnValue({ addToast } as unknown as ReturnType<typeof useToast>);
    vi.mocked(useDemoGuard).mockReturnValue(demoBlock);
    demoBlock.mockReturnValue(false);
});

afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
});

describe('Patrimony', () => {
    it('mostra o total, a composição e um card por bem, sem violações de acessibilidade', async () => {
        const { container } = mount();
        expect(screen.getByRole('heading', { name: 'Patrimônio total' })).toBeInTheDocument();
        expect(screen.getByText('R$ 719.572,52')).toBeInTheDocument();
        expect(within(screen.getByRole('list', { name: 'Composição do patrimônio' })).getAllByRole('listitem')).toHaveLength(2);
        expect(screen.getByRole('heading', { name: 'Apartamento' })).toBeInTheDocument();
        expect(screen.getByText('Corrigido pelo IPCA até out/2026')).toBeInTheDocument();
        expect(screen.getByText('+30,7%')).toBeInTheDocument();
        expect(screen.getByText('-27,7%')).toBeInTheDocument();
        expect(screen.getByText(/Outras carteiras entram pelo fechamento/)).toBeInTheDocument();
        expect(await axe(container, AXE_CONFIG)).toHaveNoViolations();
    });

    it('modo privacidade mascara valores', () => {
        vi.mocked(useWallet).mockReturnValue({ isPrivacyMode: true } as unknown as ReturnType<typeof useWallet>);
        mount();
        expect(screen.queryByText('R$ 719.572,52')).not.toBeInTheDocument();
    });

    it('sem bens: atalho por tipo abre o formulário já no tipo escolhido', async () => {
        const { container } = mount({ assets: [], composition: [] });
        expect(screen.getByText('Nenhum bem cadastrado')).toBeInTheDocument();
        expect(screen.getByText(/Por enquanto só os investimentos/)).toBeInTheDocument();
        expect(await axe(container, AXE_CONFIG)).toHaveNoViolations();
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar Veículo' }));
        const dialog = screen.getByRole('dialog', { name: 'Adicionar bem' });
        expect(within(dialog).getByLabelText('Como atualizar o valor')).toHaveValue('DEPRECIATION');
    });

    it('com bens: a lista termina num atalho para adicionar outro', () => {
        mount();
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar outro bem' }));
        expect(screen.getByRole('dialog', { name: 'Adicionar bem' })).toBeInTheDocument();
    });

    it('carregando e erro', () => {
        const { unmount } = mount({ isLoading: true });
        expect(screen.queryByRole('heading', { name: 'Patrimônio total' })).not.toBeInTheDocument();
        unmount();
        mount({ isError: true });
        fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
        expect(hook.refetch).toHaveBeenCalled();
    });

    it('cadastrar: valida, depois envia o payload do formulário', async () => {
        mount();
        fireEvent.click(screen.getAllByRole('button', { name: /Adicionar bem|Bem/ })[0]);
        const dialog = screen.getByRole('dialog', { name: 'Adicionar bem' });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Adicionar' }));
        expect(within(dialog).getByText('Dê um nome ao bem')).toBeInTheDocument();
        expect(hook.create.mutate).not.toHaveBeenCalled();

        fireEvent.click(within(dialog).getByRole('button', { name: 'Veículo' }));
        fireEvent.change(within(dialog).getByLabelText('Nome'), { target: { value: 'Carro' } });
        fireEvent.change(within(dialog).getByLabelText('Data de compra'), { target: { value: '2025-06-01' } });
        fireEvent.change(within(dialog).getByLabelText('Valor pago (R$)'), { target: { value: '9000000' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Adicionar' }));
        expect(hook.create.mutate).toHaveBeenCalledWith({
            kind: 'VEICULO', name: 'Carro', acquisitionDate: '2025-06-01', acquisitionValue: 90000,
            valuationMethod: 'DEPRECIATION', indexSeries: null, depreciationPctYear: 10,
        }, expect.any(Object));

        const { onSuccess, onError } = vi.mocked(hook.create.mutate).mock.calls[0][1] as unknown as { onSuccess: () => void; onError: (e: Error) => void };
        onError(new Error('Limite de 50 bens atingido.'));
        expect(addToast).toHaveBeenCalledWith('Limite de 50 bens atingido.', 'error');
        onSuccess();
        expect(addToast).toHaveBeenCalledWith('Bem adicionado.', 'success');
    });

    it('editar: marca venda e envia soldAt; índice e depreciação trocam com o método', () => {
        mount();
        fireEvent.click(screen.getByRole('button', { name: 'Editar Apartamento' }));
        const dialog = screen.getByRole('dialog', { name: 'Editar bem' });
        fireEvent.change(within(dialog).getByLabelText('Índice'), { target: { value: 'IGPM' } });
        fireEvent.change(within(dialog).getByLabelText('Como atualizar o valor'), { target: { value: 'DEPRECIATION' } });
        expect(within(dialog).getByLabelText('Depreciação (% ao ano)')).toBeInTheDocument();
        fireEvent.change(within(dialog).getByLabelText('Como atualizar o valor'), { target: { value: 'MANUAL' } });
        fireEvent.click(within(dialog).getByLabelText('Vendi este bem'));
        fireEvent.change(within(dialog).getByLabelText('Data de venda'), { target: { value: '2026-11-01' } });
        fireEvent.change(within(dialog).getByLabelText('Valor de venda (R$)'), { target: { value: '60000000' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));
        expect(hook.update.mutate).toHaveBeenCalledWith({
            id: 'demo-casa',
            data: expect.objectContaining({ valuationMethod: 'MANUAL', indexSeries: null, soldAt: '2026-11-01', soldValue: 600000 }),
        }, expect.any(Object));
    });

    it('atualizar valor manualmente', () => {
        mount();
        fireEvent.click(screen.getByRole('button', { name: 'Atualizar valor de Carro' }));
        const dialog = screen.getByRole('dialog', { name: 'Atualizar valor — Carro' });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar valor' }));
        expect(within(dialog).getByText('Informe o valor')).toBeInTheDocument();
        fireEvent.change(within(dialog).getByLabelText('Data'), { target: { value: '2020-01-01' } });
        fireEvent.change(within(dialog).getByLabelText('Valor atual (R$)'), { target: { value: '7500000' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar valor' }));
        expect(within(dialog).getByText('Use uma data entre a compra e hoje')).toBeInTheDocument();
        fireEvent.change(within(dialog).getByLabelText('Data'), { target: { value: '2026-12-01' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar valor' }));
        expect(hook.addValuation.mutate).toHaveBeenCalledWith({ id: 'demo-carro', date: '2026-12-01', value: 75000 }, expect.any(Object));
    });

    it('excluir pede confirmação', () => {
        mount();
        fireEvent.click(screen.getByRole('button', { name: 'Excluir Carro' }));
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
        expect(hook.remove.mutate).toHaveBeenCalledWith('demo-carro', expect.any(Object));
    });

    it('no demo nenhuma mutação sai', () => {
        demoBlock.mockReturnValue(true);
        mount();
        fireEvent.click(screen.getByRole('button', { name: 'Excluir Carro' }));
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
        fireEvent.click(screen.getByRole('button', { name: 'Atualizar valor de Carro' }));
        const dialog = screen.getByRole('dialog', { name: 'Atualizar valor — Carro' });
        fireEvent.change(within(dialog).getByLabelText('Valor atual (R$)'), { target: { value: '100' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar valor' }));
        expect(hook.remove.mutate).not.toHaveBeenCalled();
        expect(hook.addValuation.mutate).not.toHaveBeenCalled();
    });
});
