import mongoose from 'mongoose';

/**
 * Bem físico do usuário (imóvel, veículo, terreno, outros) — Patrimônio real.
 *
 * Coleção PRÓPRIA, fora de `UserAsset`, de propósito: o bem não é posição de
 * carteira. Não é cotado pelo sync, não entra em TWRR/Sharpe/beta, alocação,
 * rebalanceamento, metas nem IR. O único ponto de encontro com a carteira é a
 * soma do Patrimônio Total (`realAssetService.buildSummary`).
 *
 * Dono é o USUÁRIO, não a carteira: casa e carro são da pessoa. Nome é livre e
 * curto; não se pede endereço nem placa (LGPD: o mínimo necessário).
 */
export const REAL_ASSET_KINDS = ['IMOVEL', 'VEICULO', 'TERRENO', 'OUTRO'];
export const REAL_ASSET_METHODS = ['MANUAL', 'INDEX', 'DEPRECIATION'];
export const REAL_ASSET_INDEXES = ['IPCA', 'IGPM'];
export const MAX_MANUAL_VALUATIONS = 120;

const RealAssetSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: REAL_ASSET_KINDS, required: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    acquisitionDate: { type: Date, required: true },
    acquisitionValue: { type: Number, required: true, min: 0.01 },
    valuationMethod: { type: String, enum: REAL_ASSET_METHODS, required: true, default: 'MANUAL' },
    // Só com INDEX: corrige o valor-base pela variação mensal do índice.
    indexSeries: { type: String, enum: [...REAL_ASSET_INDEXES, null], default: null },
    // Só com DEPRECIATION: % ao ano, composto.
    depreciationPctYear: { type: Number, min: 0, max: 50, default: null },
    // Atualizações à mão. A mais recente (data ≤ a data avaliada) vira a nova
    // base de qualquer método — o usuário sabe que reformou a casa.
    manualValuations: [{
        date: { type: Date, required: true },
        value: { type: Number, required: true, min: 0 },
        _id: false,
    }],
    soldAt: { type: Date, default: null },
    soldValue: { type: Number, min: 0, default: null },
}, { timestamps: true });

RealAssetSchema.index({ user: 1, createdAt: -1 });

const RealAsset = mongoose.models.RealAsset || mongoose.model('RealAsset', RealAssetSchema);
export default RealAsset;
