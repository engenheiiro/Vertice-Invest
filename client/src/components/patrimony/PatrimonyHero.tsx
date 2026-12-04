import { FitText } from '../ui';
import { formatCurrency, formatPercent } from '../../utils/format';
import type { CompositionSlice, PatrimonyTotals } from '../../utils/realAssetView';
import { INVESTMENTS_BAR, KIND_STYLE } from './kindIcon';

interface PatrimonyHeroProps {
    totals: PatrimonyTotals;
    composition: CompositionSlice[];
    privacy: boolean;
}

const barColor = (key: CompositionSlice['key']) => (key === 'INVESTMENTS' ? INVESTMENTS_BAR : KIND_STYLE[key].bar);

/** Patrimônio Total: o número, de onde ele vem e a composição numa barra. */
export const PatrimonyHero = ({ totals, composition, privacy }: PatrimonyHeroProps) => (
    <section aria-labelledby="patrimony-total" className="bg-base border border-slate-800 rounded-2xl p-5 md:p-6">
        <h2 id="patrimony-total" className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">
            Patrimônio total
        </h2>
        <FitText className="font-extrabold tracking-tight text-white" max={36} min={22}>
            {formatCurrency(totals.total, 'BRL', { privacy })}
        </FitText>

        <dl className="grid grid-cols-2 gap-3 mt-4 max-w-md">
            <div>
                <dt className="text-[11px] text-slate-500">Investimentos</dt>
                <dd className="text-sm font-bold text-slate-200">{formatCurrency(totals.investments, 'BRL', { privacy })}</dd>
            </div>
            <div>
                <dt className="text-[11px] text-slate-500">Bens</dt>
                <dd className="text-sm font-bold text-slate-200">{formatCurrency(totals.realAssets, 'BRL', { privacy })}</dd>
            </div>
        </dl>

        {composition.length > 0 && (
            <div className="mt-5">
                <div className="flex h-2.5 w-full rounded-full overflow-hidden bg-slate-800" aria-hidden="true">
                    {composition.map((slice) => (
                        <div key={slice.key} className={barColor(slice.key)} style={{ width: `${slice.pct}%` }} />
                    ))}
                </div>
                <ul className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3" aria-label="Composição do patrimônio">
                    {composition.map((slice) => (
                        <li key={slice.key} className="flex items-center gap-1.5 text-[11px] text-slate-400">
                            <span className={`w-2 h-2 rounded-full ${barColor(slice.key)}`} aria-hidden="true" />
                            {slice.label}
                            <span className="font-bold text-slate-300">{formatPercent(slice.pct, { decimals: 1, privacy })}</span>
                        </li>
                    ))}
                </ul>
            </div>
        )}

        <p className="text-[11px] text-slate-500 mt-4 leading-relaxed">
            Valor dos bens é estimado e não entra na rentabilidade, no rebalanceamento nem no IR da carteira.
            {totals.usesSnapshot && ' Outras carteiras entram pelo fechamento mais recente.'}
        </p>
    </section>
);
