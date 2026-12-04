import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'jest-axe';
import { PatrimonyCard } from './PatrimonyCard';
import { useRealAssets } from '../../hooks/useRealAssets';
import { useWallet } from '../../contexts/WalletContext';

vi.mock('../../hooks/useRealAssets', () => ({ useRealAssets: vi.fn() }));
vi.mock('../../contexts/WalletContext', () => ({ useWallet: vi.fn() }));

const mount = ({ assets = [{ id: 'r1' }], isLoading = false, privacy = false } = {}) => {
    vi.mocked(useRealAssets).mockReturnValue({
        assets, isLoading, totals: { investments: 100, realAssets: 200, total: 300, usesSnapshot: false },
    } as unknown as ReturnType<typeof useRealAssets>);
    vi.mocked(useWallet).mockReturnValue({ isPrivacyMode: privacy } as unknown as ReturnType<typeof useWallet>);
    return render(<MemoryRouter><PatrimonyCard /></MemoryRouter>);
};

afterEach(() => vi.clearAllMocks());

describe('PatrimonyCard', () => {
    it('com bens: total, valor dos bens e link para a página', async () => {
        const { container } = mount();
        expect(screen.getByText('R$ 300,00')).toBeInTheDocument();
        expect(screen.getByText('Bens: R$ 200,00')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /Ver patrimônio/ })).toHaveAttribute('href', '/patrimonio');
        expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
    });

    it('sem bens convida a cadastrar', () => {
        mount({ assets: [] });
        expect(screen.getByText('Inclua casa, carro e outros bens')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /Adicionar bens/ })).toBeInTheDocument();
    });

    it('carregando não mostra número; privacidade mascara', () => {
        const { unmount } = mount({ isLoading: true });
        expect(screen.queryByText('R$ 300,00')).not.toBeInTheDocument();
        unmount();
        mount({ privacy: true });
        expect(screen.queryByText('R$ 300,00')).not.toBeInTheDocument();
    });
});
