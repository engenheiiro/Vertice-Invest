import { useState } from 'react';
import { House, Plus } from 'lucide-react';
import { Header } from '../components/dashboard/Header';
import { ConfirmModal, EmptyState, SkeletonCard } from '../components/ui';
import { PatrimonyHero } from '../components/patrimony/PatrimonyHero';
import { PatrimonyComposition } from '../components/patrimony/PatrimonyComposition';
import { RealAssetEmpty } from '../components/patrimony/RealAssetEmpty';
import { RealAssetCard } from '../components/patrimony/RealAssetCard';
import { RealAssetFormModal } from '../components/patrimony/RealAssetFormModal';
import { ValuationModal } from '../components/patrimony/ValuationModal';
import { useRealAssets } from '../hooks/useRealAssets';
import { useWallet } from '../contexts/WalletContext';
import { useToast } from '../contexts/ToastContext';
import { useDemoGuard } from '../hooks/useDemoGuard';
import type { RealAsset, RealAssetKind, RealAssetPayload } from '../services/realAssets';

const PRIMARY_BUTTON = 'inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-bold '
    + 'rounded-xl px-4 py-2.5 text-sm transition-colors';
const ADD_TILE = 'min-h-[148px] rounded-2xl border border-dashed border-slate-700 text-slate-500 hover:text-slate-200 '
    + 'hover:border-slate-500 hover:bg-base/60 transition-colors flex flex-col items-center justify-center gap-2 text-sm font-semibold';

/**
 * Patrimônio real: investimentos + bens físicos (casa, carro, terreno, outros).
 * Os bens não são posições de carteira — moram aqui e só aqui somam ao total.
 */
export const Patrimony = () => {
    const { assets, totals, composition, isLoading, isError, refetch, create, update, addValuation, remove } = useRealAssets();
    const { isPrivacyMode } = useWallet();
    const { addToast } = useToast();
    const blockInDemo = useDemoGuard();

    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState<RealAsset | null>(null);
    const [newKind, setNewKind] = useState<RealAssetKind | undefined>(undefined);
    const [revaluing, setRevaluing] = useState<RealAsset | null>(null);
    const [deleting, setDeleting] = useState<RealAsset | null>(null);

    const openCreate = (kind?: RealAssetKind) => { setEditing(null); setNewKind(kind); setFormOpen(true); };
    const openEdit = (asset: RealAsset) => { setEditing(asset); setFormOpen(true); };
    const closeForm = () => { setFormOpen(false); setEditing(null); };

    const fail = (error: Error) => addToast(error.message, 'error');

    const save = (payload: RealAssetPayload) => {
        if (blockInDemo()) return closeForm();
        const done = { onSuccess: () => { addToast(editing ? 'Bem atualizado.' : 'Bem adicionado.', 'success'); closeForm(); }, onError: fail };
        if (editing) update.mutate({ id: editing.id, data: payload }, done);
        else create.mutate(payload, done);
    };

    const saveValuation = (data: { date: string; value: number }) => {
        if (!revaluing || blockInDemo()) return setRevaluing(null);
        addValuation.mutate({ id: revaluing.id, ...data }, {
            onSuccess: () => { addToast('Valor atualizado.', 'success'); setRevaluing(null); },
            onError: fail,
        });
    };

    const confirmDelete = () => {
        if (!deleting || blockInDemo()) return setDeleting(null);
        remove.mutate(deleting.id, { onSuccess: () => addToast('Bem excluído.', 'success'), onError: fail });
        setDeleting(null);
    };

    return (
        <div className="min-h-screen bg-deep text-white pb-[calc(5rem+env(safe-area-inset-bottom))] xl:pb-8">
            <Header />
            <main id="main-content" className="max-w-[1360px] mx-auto p-4 md:p-6">
                <div className="flex items-start justify-between gap-4 mb-6">
                    <div>
                        <h1 className="text-xl md:text-2xl font-bold text-slate-100 flex items-center gap-2">
                            <House className="text-blue-400" size={24} aria-hidden="true" /> Patrimônio
                        </h1>
                        <p className="text-sm text-slate-500 mt-1">Seus investimentos e seus bens — casa, carro, terreno — num número só.</p>
                    </div>
                    <button type="button" onClick={() => openCreate()} aria-label="Adicionar bem" title="Adicionar bem"
                        className={`${PRIMARY_BUTTON} shrink-0`}>
                        <Plus size={16} aria-hidden="true" /> <span className="hidden sm:inline">Adicionar bem</span>
                    </button>
                </div>

                {isLoading ? (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                        <SkeletonCard className="h-56" /><SkeletonCard className="h-56 lg:col-span-2" />
                    </div>
                ) : isError ? (
                    <div className="bg-base border border-slate-800 rounded-2xl">
                        <EmptyState title="Não foi possível carregar seu patrimônio" description="Verifique a conexão e tente de novo."
                            action={<button type="button" onClick={() => refetch()} className={PRIMARY_BUTTON}>Tentar de novo</button>} />
                    </div>
                ) : (
                    <div className="space-y-8">
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                            <PatrimonyHero totals={totals} assetCount={assets.length} privacy={isPrivacyMode} />
                            <div className="lg:col-span-2">
                                <PatrimonyComposition composition={composition} totals={totals} hasAssets={assets.length > 0} privacy={isPrivacyMode} />
                            </div>
                        </div>

                        <section aria-labelledby="real-assets-title">
                            <div className="flex items-baseline gap-2 mb-3">
                                <h2 id="real-assets-title" className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">Seus bens</h2>
                                {assets.length > 0 && <span className="text-[11px] font-bold text-slate-600">{assets.length}</span>}
                            </div>
                            {assets.length === 0 ? (
                                <RealAssetEmpty onPick={openCreate} />
                            ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                                    {assets.map((asset) => (
                                        <RealAssetCard key={asset.id} asset={asset} privacy={isPrivacyMode}
                                            onEdit={openEdit} onRevalue={setRevaluing} onDelete={setDeleting} />
                                    ))}
                                    <button type="button" onClick={() => openCreate()} className={ADD_TILE}>
                                        <Plus size={20} aria-hidden="true" /> Adicionar outro bem
                                    </button>
                                </div>
                            )}
                        </section>
                    </div>
                )}
            </main>

            <RealAssetFormModal isOpen={formOpen} asset={editing} initialKind={newKind} isSaving={create.isPending || update.isPending}
                onClose={closeForm} onSubmit={save} />
            <ValuationModal asset={revaluing} isSaving={addValuation.isPending} onClose={() => setRevaluing(null)} onSubmit={saveValuation} />
            <ConfirmModal isOpen={Boolean(deleting)} onClose={() => setDeleting(null)} onConfirm={confirmDelete}
                title="Excluir bem" isDestructive confirmText="Excluir"
                message={`"${deleting?.name ?? ''}" sai do seu patrimônio, com o histórico de valores. Isso não pode ser desfeito.`} />
        </div>
    );
};
