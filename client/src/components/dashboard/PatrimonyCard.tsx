import { Link } from 'react-router-dom';
import { ArrowRight, House } from 'lucide-react';
import { FitText } from '../ui';
import { formatCurrency } from '../../utils/format';
import { useRealAssets } from '../../hooks/useRealAssets';
import { useWallet } from '../../contexts/WalletContext';

/** Card lateral do Terminal: Patrimônio Total e o atalho para a página. */
export const PatrimonyCard = () => {
    const { totals, assets, isLoading } = useRealAssets();
    const { isPrivacyMode } = useWallet();
    const privacy = { privacy: isPrivacyMode };

    return (
        <section aria-labelledby="patrimony-card-title" className="bg-base border border-slate-800 rounded-2xl p-5 hover:border-slate-700 transition-colors">
            <div className="flex justify-between items-start mb-3">
                <span className="w-[30px] h-[30px] rounded-[9px] bg-blue-500/10 text-blue-400 flex items-center justify-center" aria-hidden="true">
                    <House size={16} />
                </span>
            </div>
            <h2 id="patrimony-card-title" className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">Patrimônio total</h2>
            {isLoading ? (
                <div className="h-4 w-32 bg-slate-800 rounded animate-pulse mt-1 mb-4" />
            ) : (
                <>
                    <FitText className="font-extrabold tracking-tight text-white" max={24} min={14}>
                        {formatCurrency(totals.total, 'BRL', privacy)}
                    </FitText>
                    <p className="text-[11px] text-slate-500 mt-1 mb-3">
                        {assets.length > 0
                            ? `Bens: ${formatCurrency(totals.realAssets, 'BRL', privacy)}`
                            : 'Inclua casa, carro e outros bens'}
                    </p>
                </>
            )}
            <Link to="/patrimonio" className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-400 hover:brightness-110">
                {assets.length > 0 ? 'Ver patrimônio' : 'Adicionar bens'} <ArrowRight size={12} aria-hidden="true" />
            </Link>
        </section>
    );
};
