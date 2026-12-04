import { Wallet } from 'lucide-react';
import { formatCurrency, formatPercent } from '../../utils/format';
import type { CompositionSlice, PatrimonyTotals } from '../../utils/realAssetView';
import { INVESTMENTS_BAR, KIND_STYLE } from './kindIcon';

interface PatrimonyCompositionProps {
    composition: CompositionSlice[];
    totals: PatrimonyTotals;
    hasAssets: boolean;
    privacy: boolean;
}

const sliceStyle = (key: CompositionSlice['key']) => (key === 'INVESTMENTS'
    ? { Icon: Wallet, tone: 'bg-emerald-500/10 text-emerald-400', bar: INVESTMENTS_BAR }
    : KIND_STYLE[key]);

/** De onde vem o Patrimônio Total: barra empilhada e uma linha por parte, em R$ e %. */
export const PatrimonyComposition = ({ composition, totals, hasAssets, privacy }: PatrimonyCompositionProps) => (
    <section aria-labelledby="patrimony-composition" className="h-full bg-base border border-slate-800 rounded-2xl p-5 md:p-6 flex flex-col">
        <h2 id="patrimony-composition" className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Composição</h2>

        {composition.length > 0 && (
            <div className="flex h-3 w-full rounded-full overflow-hidden bg-slate-800 mt-4 gap-0.5" aria-hidden="true">
                {composition.map((slice) => (
                    <div key={slice.key} className={sliceStyle(slice.key).bar} style={{ width: `${slice.pct}%` }} />
                ))}
            </div>
        )}

        <ul className="mt-4 divide-y divide-slate-800/70" aria-label="Composição do patrimônio">
            {composition.map((slice) => {
                const { Icon, tone } = sliceStyle(slice.key);
                return (
                    <li key={slice.key} className="flex items-center gap-3 py-2.5">
                        <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${tone}`} aria-hidden="true">
                            <Icon size={16} />
                        </span>
                        <span className="flex-1 min-w-0 text-sm font-semibold text-slate-200 truncate">{slice.label}</span>
                        <span className="text-sm font-bold text-slate-100 tabular-nums">{formatCurrency(slice.value, 'BRL', { privacy })}</span>
                        <span className="w-14 text-right text-xs font-bold text-slate-400 tabular-nums">
                            {formatPercent(slice.pct, { decimals: 1, privacy })}
                        </span>
                    </li>
                );
            })}
        </ul>

        {!hasAssets && (
            <p className="mt-2 text-xs text-slate-400">
                Por enquanto só os investimentos. Cadastre casa, carro ou terreno para ver o retrato completo.
            </p>
        )}

        <p className="mt-auto pt-4 text-[11px] text-slate-500 leading-relaxed">
            Valor dos bens é estimado e não entra na rentabilidade, no rebalanceamento nem no IR da carteira.
            {totals.usesSnapshot && ' Outras carteiras entram pelo fechamento mais recente.'}
        </p>
    </section>
);
