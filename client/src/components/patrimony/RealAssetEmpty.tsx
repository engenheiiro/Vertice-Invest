import { Plus } from 'lucide-react';
import type { RealAssetKind } from '../../services/realAssets';
import { KIND_LABEL, KIND_ORDER } from '../../utils/realAssetView';
import { KIND_STYLE } from './kindIcon';

const KIND_HINT: Record<RealAssetKind, string> = {
    IMOVEL: 'Casa, apartamento, sala comercial',
    VEICULO: 'Carro, moto, barco',
    TERRENO: 'Lote, chácara, área rural',
    OUTRO: 'Joias, obras de arte, equipamentos',
};

const TILE = 'group flex items-center gap-3 text-left rounded-xl border border-slate-800 bg-card p-4 '
    + 'hover:border-slate-600 hover:bg-elevated transition-colors';

/** Lista vazia: um atalho por tipo de bem, que já abre o formulário no tipo escolhido. */
export const RealAssetEmpty = ({ onPick }: { onPick: (kind: RealAssetKind) => void }) => (
    <div className="bg-base border border-slate-800 rounded-2xl p-6 md:p-8">
        <div className="text-center max-w-md mx-auto">
            <h3 className="text-base font-bold text-slate-200">Nenhum bem cadastrado</h3>
            <p className="mt-1.5 text-sm text-slate-500">
                Escolha o tipo do bem. O valor é estimado sozinho pela inflação ou pela depreciação, e você pode atualizar quando quiser.
            </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-6">
            {KIND_ORDER.map((kind) => {
                const { Icon, tone } = KIND_STYLE[kind];
                return (
                    <button key={kind} type="button" onClick={() => onPick(kind)} aria-label={`Adicionar ${KIND_LABEL[kind]}`}
                        className={TILE}>
                        <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tone}`} aria-hidden="true">
                            <Icon size={20} />
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-sm font-bold text-slate-100">{KIND_LABEL[kind]}</span>
                            <span className="block text-[11px] text-slate-500 truncate">{KIND_HINT[kind]}</span>
                        </span>
                        <Plus size={16} className="text-slate-600 group-hover:text-slate-300 shrink-0" aria-hidden="true" />
                    </button>
                );
            })}
        </div>
    </div>
);
