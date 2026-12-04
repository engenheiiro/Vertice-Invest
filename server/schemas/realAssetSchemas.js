import { z } from 'zod';
import { typeMessages } from './zodMessages.js';
import { calendarDate } from './calendarDate.js';
import { REAL_ASSET_INDEXES, REAL_ASSET_KINDS, REAL_ASSET_METHODS } from '../models/RealAsset.js';

/**
 * Schemas das rotas de Patrimônio real (`/api/real-assets`). Estrutura e faixas
 * aqui; coerência entre datas (venda depois da compra, nada no futuro) e entre
 * método e parâmetros depois de mesclar com o documento salvo ficam no serviço.
 */
const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'ID inválido');
const MAX_VALUE = 1e11; // R$ 100 bilhões: acima disso é erro de digitação

const money = (label) => z.coerce.number(typeMessages({ required: `${label} é obrigatório`, invalid: `${label} inválido` }))
    .finite(`${label} inválido`)
    .positive(`${label} deve ser maior que zero`)
    .max(MAX_VALUE, `${label} muito alto`);

const fields = {
    kind: z.enum(REAL_ASSET_KINDS, { error: 'Tipo de bem inválido' }),
    name: z.string(typeMessages({ required: 'Nome é obrigatório' })).trim().min(1, 'Nome é obrigatório').max(60, 'Nome muito longo'),
    acquisitionDate: calendarDate('Data de compra inválida'),
    acquisitionValue: money('Valor de compra'),
    valuationMethod: z.enum(REAL_ASSET_METHODS, { error: 'Forma de atualização inválida' }),
    indexSeries: z.enum(REAL_ASSET_INDEXES, { error: 'Índice inválido' }).nullable(),
    depreciationPctYear: z.coerce.number().finite('Depreciação inválida').min(0, 'Depreciação não pode ser negativa')
        .max(50, 'Depreciação acima de 50% ao ano').nullable(),
    soldAt: calendarDate('Data de venda inválida').nullable(),
    soldValue: z.coerce.number().finite('Valor de venda inválido').nonnegative('Valor de venda inválido')
        .max(MAX_VALUE, 'Valor de venda muito alto').nullable(),
};

// POST /real-assets
export const createRealAssetSchema = z.object({
    body: z.object({
        kind: fields.kind,
        name: fields.name,
        acquisitionDate: fields.acquisitionDate,
        acquisitionValue: fields.acquisitionValue,
        valuationMethod: fields.valuationMethod.default('MANUAL'),
        indexSeries: fields.indexSeries.optional(),
        depreciationPctYear: fields.depreciationPctYear.optional(),
    }),
});

// PUT /real-assets/:id — tudo opcional; o serviço confere a coerência final.
export const updateRealAssetSchema = z.object({
    params: z.object({ id: objectId }),
    body: z.object({
        kind: fields.kind.optional(),
        name: fields.name.optional(),
        acquisitionDate: fields.acquisitionDate.optional(),
        acquisitionValue: fields.acquisitionValue.optional(),
        valuationMethod: fields.valuationMethod.optional(),
        indexSeries: fields.indexSeries.optional(),
        depreciationPctYear: fields.depreciationPctYear.optional(),
        soldAt: fields.soldAt.optional(),
        soldValue: fields.soldValue.optional(),
    }),
});

// POST /real-assets/:id/valuations — atualização manual de valor.
export const addValuationSchema = z.object({
    params: z.object({ id: objectId }),
    body: z.object({
        date: calendarDate('Data inválida'),
        value: z.coerce.number(typeMessages({ required: 'Valor é obrigatório', invalid: 'Valor inválido' }))
            .finite('Valor inválido')
            .nonnegative('Valor não pode ser negativo')
            .max(MAX_VALUE, 'Valor muito alto'),
    }),
});

export const realAssetIdSchema = z.object({
    params: z.object({ id: objectId }),
});
