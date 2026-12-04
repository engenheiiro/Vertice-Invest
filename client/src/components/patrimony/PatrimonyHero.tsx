import { House } from 'lucide-react';
import { FitText } from '../ui';
import { formatCurrency, formatPercent } from '../../utils/format';
import type { PatrimonyTotals } from '../../utils/realAssetView';

interface PatrimonyHeroProps {
    totals: PatrimonyTotals;
    assetCount: number;
    privacy: boolean;
}

/** Frase sob o total: quanto do patrimônio está em bens, ou o convite quando não há nenhum. */
const shareLine = (totals: PatrimonyTotals, assetCount: number, privacy: boolean) => {
    if (assetCount === 0 || totals.total <= 0) return 'Só investimentos, por enquanto';
    const pct = formatPercent((totals.realAssets / totals.total) * 100, { decimals: 0, privacy });
    return `${pct} em ${assetCount === 1 ? '1 bem físico' : `${assetCount} bens físicos`}`;
};

/**
 * Card "herói" do Patrimônio Total, irmão do card de Patrimônio Líquido da
 * Carteira/Terminal: mesmo desenho, em azul (a cor do Patrimônio no menu).
 * Fundo escuro nos dois temas → cores fixas, que o tema claro não sobrescreve.
 */
const HERO_STYLE = {
    background: 'linear-gradient(180deg, #1d4ed8, #1e3a8a)',
    boxShadow: '0 14px 30px -18px rgba(30,58,138,.9)',
} as const;

export const PatrimonyHero = ({ totals, assetCount, privacy }: PatrimonyHeroProps) => (
    <section aria-labelledby="patrimony-total" className="relative h-full overflow-hidden rounded-2xl p-5 md:p-6 text-[#fff] flex flex-col" style={HERO_STYLE}>
        <div
            className="absolute right-[-40px] top-[-40px] w-[170px] h-[170px] rounded-full pointer-events-none"
            style={{ background: 'radial-gradient(circle, rgba(255,255,255,.16), transparent 70%)' }}
        />
        <div className="relative flex items-start justify-between">
            <h2 id="patrimony-total" className="text-[10px] font-bold uppercase tracking-widest text-[rgba(255,255,255,0.72)]">
                Patrimônio total
            </h2>
            <span className="w-[30px] h-[30px] rounded-[9px] bg-white/[0.14] flex items-center justify-center text-[#eaf1ff]" aria-hidden="true">
                <House size={16} />
            </span>
        </div>

        <FitText className="relative mt-2 font-extrabold tracking-tight" max={34} min={18}>
            {formatCurrency(totals.total, 'BRL', { privacy })}
        </FitText>
        <p className="relative mt-1 mb-6 text-xs font-semibold text-[rgba(255,255,255,0.72)]">{shareLine(totals, assetCount, privacy)}</p>

        <dl className="relative grid grid-cols-2 gap-3 mt-auto pt-4 border-t border-white/[0.14]">
            <div className="min-w-0">
                <dt className="text-[9px] font-bold uppercase tracking-wider text-[rgba(255,255,255,0.6)] mb-0.5">Investimentos</dt>
                <dd className="text-sm font-bold truncate">{formatCurrency(totals.investments, 'BRL', { privacy })}</dd>
            </div>
            <div className="min-w-0">
                <dt className="text-[9px] font-bold uppercase tracking-wider text-[rgba(255,255,255,0.6)] mb-0.5">Bens</dt>
                <dd className="text-sm font-bold truncate">{formatCurrency(totals.realAssets, 'BRL', { privacy })}</dd>
            </div>
        </dl>
    </section>
);
