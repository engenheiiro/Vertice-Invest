import { useEffect, useId, useState, type FormEvent } from 'react';
import { Button, CurrencyInput, Input, Modal } from '../ui';
import type { RealAsset, RealAssetIndex, RealAssetKind, RealAssetMethod, RealAssetPayload } from '../../services/realAssets';
import {
    INDEX_LABEL,
    KIND_LABEL,
    KIND_ORDER,
    assetToForm,
    brazilToday,
    emptyForm,
    formToPayload,
    validateForm,
    type RealAssetForm,
    type RealAssetFormErrors,
} from '../../utils/realAssetView';
import { KIND_STYLE } from './kindIcon';

interface RealAssetFormModalProps {
    isOpen: boolean;
    /** Bem em edição; ausente = cadastro novo. */
    asset?: RealAsset | null;
    /** Tipo já escolhido num cadastro novo (atalho da lista vazia). */
    initialKind?: RealAssetKind;
    isSaving: boolean;
    onClose: () => void;
    onSubmit: (payload: RealAssetPayload) => void;
}

const LABEL = 'block text-[10px] font-bold uppercase tracking-wider text-slate-500 ml-1 mb-1.5';
const FIELD = 'w-full bg-card ring-1 ring-inset ring-slate-800 rounded-xl px-3 py-2.5 text-sm text-slate-200 focus:ring-blue-500 focus:outline-none';

const METHOD_LABEL: Record<RealAssetMethod, string> = {
    INDEX: 'Corrigir por índice de inflação',
    DEPRECIATION: 'Depreciar um percentual ao ano',
    MANUAL: 'Eu atualizo o valor à mão',
};

/** Cadastro e edição de bem. A regra (validação, payload) mora em `realAssetView`. */
export const RealAssetFormModal = ({ isOpen, asset, initialKind, isSaving, onClose, onSubmit }: RealAssetFormModalProps) => {
    const isEdit = Boolean(asset);
    const [form, setForm] = useState<RealAssetForm>(() => (asset ? assetToForm(asset) : emptyForm(initialKind)));
    const [errors, setErrors] = useState<RealAssetFormErrors>({});
    const id = useId();
    const today = brazilToday();

    useEffect(() => {
        if (!isOpen) return;
        setForm(asset ? assetToForm(asset) : emptyForm(initialKind));
        setErrors({});
    }, [isOpen, asset, initialKind]);

    const set = <K extends keyof RealAssetForm>(key: K, value: RealAssetForm[K]) => setForm((f) => ({ ...f, [key]: value }));

    // Trocar o tipo num cadastro novo troca também o método sugerido.
    const pickKind = (kind: RealAssetKind) => setForm((f) => (isEdit ? { ...f, kind } : {
        ...emptyForm(kind), name: f.name, acquisitionDate: f.acquisitionDate, acquisitionValue: f.acquisitionValue,
    }));

    const submit = (event: FormEvent) => {
        event.preventDefault();
        const found = validateForm(form, today);
        setErrors(found);
        if (Object.keys(found).length === 0) onSubmit(formToPayload(form, { isEdit }));
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={isEdit ? 'Editar bem' : 'Adicionar bem'} maxWidth="max-w-lg">
            <form onSubmit={submit} noValidate>
                <fieldset className="mb-4">
                    <legend className={LABEL}>Tipo</legend>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {KIND_ORDER.map((kind) => {
                            const { Icon } = KIND_STYLE[kind];
                            const active = form.kind === kind;
                            return (
                                <button key={kind} type="button" aria-pressed={active} onClick={() => pickKind(kind)}
                                    className={`flex flex-col items-center gap-1 rounded-xl py-3 text-xs font-semibold ring-1 ring-inset transition-colors ${
                                        active ? 'ring-blue-500 bg-blue-500/10 text-white' : 'ring-slate-800 text-slate-400 hover:text-white'}`}>
                                    <Icon size={18} aria-hidden="true" />
                                    {KIND_LABEL[kind]}
                                </button>
                            );
                        })}
                    </div>
                </fieldset>

                <Input label="Nome" value={form.name} maxLength={60} placeholder="Ex.: Apartamento, Carro da família"
                    onChange={(e) => set('name', e.target.value)} error={errors.name} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3">
                    <Input label="Data de compra" type="date" max={today} value={form.acquisitionDate}
                        onChange={(e) => set('acquisitionDate', e.target.value)} error={errors.acquisitionDate} />
                    <CurrencyInput label="Valor pago (R$)" inputMode="decimal" value={form.acquisitionValue}
                        onChange={(v) => set('acquisitionValue', v)} error={errors.acquisitionValue} />
                </div>

                <div className="mb-4">
                    <label htmlFor={`${id}-method`} className={LABEL}>Como atualizar o valor</label>
                    <select id={`${id}-method`} className={FIELD} value={form.valuationMethod}
                        onChange={(e) => set('valuationMethod', e.target.value as RealAssetMethod)}>
                        {(['INDEX', 'DEPRECIATION', 'MANUAL'] as const).map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
                    </select>
                </div>

                {form.valuationMethod === 'INDEX' && (
                    <div className="mb-4">
                        <label htmlFor={`${id}-index`} className={LABEL}>Índice</label>
                        <select id={`${id}-index`} className={FIELD} value={form.indexSeries}
                            onChange={(e) => set('indexSeries', e.target.value as RealAssetIndex)}>
                            {(['IPCA', 'IGPM'] as const).map((i) => <option key={i} value={i}>{INDEX_LABEL[i]}</option>)}
                        </select>
                        <p className="text-[11px] text-slate-500 mt-1.5 ml-1">IGP-M é o índice dos aluguéis; IPCA, da inflação ao consumidor.</p>
                    </div>
                )}
                {form.valuationMethod === 'DEPRECIATION' && (
                    <Input label="Depreciação (% ao ano)" type="number" inputMode="decimal" min={0} max={50} step="0.5"
                        value={form.depreciationPctYear} onChange={(e) => set('depreciationPctYear', e.target.value)}
                        error={errors.depreciationPctYear} />
                )}

                {isEdit && (
                    <div className="mb-4 rounded-xl ring-1 ring-inset ring-slate-800 p-3">
                        <label className="flex items-center gap-2 text-sm text-slate-300">
                            <input type="checkbox" checked={form.sold} onChange={(e) => set('sold', e.target.checked)} className="w-4 h-4" />
                            Vendi este bem
                        </label>
                        {form.sold && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 mt-3">
                                <Input label="Data de venda" type="date" max={today} value={form.soldAt}
                                    onChange={(e) => set('soldAt', e.target.value)} error={errors.soldAt} containerClassName="mb-0" />
                                <CurrencyInput label="Valor de venda (R$)" inputMode="decimal" value={form.soldValue}
                                    onChange={(v) => set('soldValue', v)} containerClassName="mb-0" />
                            </div>
                        )}
                    </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                    <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
                    <Button type="submit" isLoading={isSaving}>{isEdit ? 'Salvar' : 'Adicionar'}</Button>
                </div>
            </form>
        </Modal>
    );
};
