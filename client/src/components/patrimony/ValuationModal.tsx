import { useEffect, useState, type FormEvent } from 'react';
import { Button, CurrencyInput, Input, Modal } from '../ui';
import type { RealAsset } from '../../services/realAssets';
import { parseCurrencyToFloat } from '../../utils/assetTransaction';
import { brazilToday } from '../../utils/realAssetView';

interface ValuationModalProps {
    asset: RealAsset | null;
    isSaving: boolean;
    onClose: () => void;
    onSubmit: (data: { date: string; value: number }) => void;
}

/**
 * Atualização manual de valor (avaliação, anúncio, reforma). Vira a nova base:
 * no método por índice, a correção passa a partir dela.
 */
export const ValuationModal = ({ asset, isSaving, onClose, onSubmit }: ValuationModalProps) => {
    const today = brazilToday();
    const [date, setDate] = useState(today);
    const [value, setValue] = useState('');
    const [error, setError] = useState<{ date?: string; value?: string }>({});

    useEffect(() => {
        if (!asset) return;
        setDate(today);
        setValue('');
        setError({});
    }, [asset, today]);

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!asset) return;
        const amount = parseCurrencyToFloat(value);
        const found: typeof error = {};
        if (!date || date > today || date < asset.acquisitionDate) found.date = 'Use uma data entre a compra e hoje';
        if (!(amount >= 0)) found.value = 'Informe o valor';
        setError(found);
        if (!found.date && !found.value) onSubmit({ date, value: amount });
    };

    return (
        <Modal isOpen={Boolean(asset)} onClose={onClose} title={asset ? `Atualizar valor — ${asset.name}` : ''} maxWidth="max-w-md">
            <form onSubmit={submit} noValidate>
                <p className="text-xs text-slate-400 mb-4 leading-relaxed">
                    Use uma avaliação, anúncio ou a Tabela FIPE. Esse valor passa a ser a base das próximas correções.
                </p>
                <Input label="Data" type="date" max={today} min={asset?.acquisitionDate} value={date}
                    onChange={(e) => setDate(e.target.value)} error={error.date} />
                <CurrencyInput label="Valor atual (R$)" inputMode="decimal" value={value} onChange={setValue} error={error.value} />
                <div className="flex justify-end gap-2 pt-2">
                    <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
                    <Button type="submit" isLoading={isSaving}>Salvar valor</Button>
                </div>
            </form>
        </Modal>
    );
};
