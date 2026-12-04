import { AlertTriangle, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import type { RealAsset } from '../../services/realAssets';
import { formatCurrency, formatPercent } from '../../utils/format';
import { KIND_LABEL, describeValuation } from '../../utils/realAssetView';
import { KIND_STYLE } from './kindIcon';

interface RealAssetCardProps {
    asset: RealAsset;
    privacy: boolean;
    onEdit: (asset: RealAsset) => void;
    onRevalue: (asset: RealAsset) => void;
    onDelete: (asset: RealAsset) => void;
}

const gainTone = (gain: number | null) => {
    if (gain === null || gain === 0) return 'text-slate-400';
    return gain > 0 ? 'text-emerald-400' : 'text-red-400';
};

/** Um bem: valor estimado, ganho desde a compra e como o valor foi obtido. */
export const RealAssetCard = ({ asset, privacy, onEdit, onRevalue, onDelete }: RealAssetCardProps) => {
    const { Icon, tone } = KIND_STYLE[asset.kind];
    const note = describeValuation(asset);
    const sold = asset.valuation.source === 'SOLD';

    return (
        <article className={`bg-base border border-slate-800 rounded-2xl p-4 flex flex-col gap-3 ${sold ? 'opacity-60' : ''}`}>
            <header className="flex items-start gap-3">
                <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tone}`} aria-hidden="true">
                    <Icon size={20} />
                </span>
                <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold text-white truncate">{asset.name}</h3>
                    <p className="text-[11px] text-slate-500">{KIND_LABEL[asset.kind]}</p>
                </div>
                <div className="flex gap-1">
                    {!sold && (
                        <button type="button" onClick={() => onRevalue(asset)} aria-label={`Atualizar valor de ${asset.name}`}
                            className="w-11 h-11 md:w-8 md:h-8 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center">
                            <RefreshCw size={15} />
                        </button>
                    )}
                    <button type="button" onClick={() => onEdit(asset)} aria-label={`Editar ${asset.name}`}
                        className="w-11 h-11 md:w-8 md:h-8 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center">
                        <Pencil size={15} />
                    </button>
                    <button type="button" onClick={() => onDelete(asset)} aria-label={`Excluir ${asset.name}`}
                        className="w-11 h-11 md:w-8 md:h-8 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-800 flex items-center justify-center">
                        <Trash2 size={15} />
                    </button>
                </div>
            </header>

            <div className="flex items-end justify-between gap-3">
                <div>
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">{sold ? 'Vendido por' : 'Valor estimado'}</p>
                    <p className="text-lg font-extrabold text-white">
                        {formatCurrency(sold ? asset.soldValue : asset.valuation.value, 'BRL', { privacy })}
                    </p>
                </div>
                {!sold && asset.gain !== null && (
                    <p className={`text-xs font-bold ${gainTone(asset.gain)}`}>
                        {formatPercent(asset.gainPct, { sign: true, decimals: 1, privacy })}
                        <span className="block text-[10px] font-medium text-slate-500 text-right">desde a compra</span>
                    </p>
                )}
            </div>

            <p className={`text-[11px] flex items-center gap-1.5 ${note.tone === 'warn' ? 'text-yellow-400' : 'text-slate-500'}`}>
                {note.tone === 'warn' && <AlertTriangle size={12} aria-hidden="true" />}
                {note.text}
            </p>
        </article>
    );
};
