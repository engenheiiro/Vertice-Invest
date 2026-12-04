import { Car, Gem, House, LandPlot } from 'lucide-react';
import type { RealAssetKind } from '../../services/realAssets';

/** Ícone e cor de cada tipo de bem — mesma paleta na barra, no card e no Dashboard. */
export const KIND_STYLE: Record<RealAssetKind, { Icon: typeof House; tone: string; bar: string }> = {
    IMOVEL: { Icon: House, tone: 'bg-blue-500/10 text-blue-400', bar: 'bg-blue-500' },
    VEICULO: { Icon: Car, tone: 'bg-purple-500/10 text-purple-400', bar: 'bg-purple-500' },
    TERRENO: { Icon: LandPlot, tone: 'bg-amber-500/10 text-amber-400', bar: 'bg-amber-500' },
    OUTRO: { Icon: Gem, tone: 'bg-cyan-500/10 text-cyan-400', bar: 'bg-cyan-500' },
};

export const INVESTMENTS_BAR = 'bg-emerald-500';
