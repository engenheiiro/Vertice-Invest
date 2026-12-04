import { useState } from 'react';
import { House, Plus } from 'lucide-react';
import { Header } from '../components/dashboard/Header';
import { Button, ConfirmModal, EmptyState, SkeletonCard } from '../components/ui';
import { PatrimonyHero } from '../components/patrimony/PatrimonyHero';
import { RealAssetCard } from '../components/patrimony/RealAssetCard';
import { RealAssetFormModal } from '../components/patrimony/RealAssetFormModal';
import { ValuationModal } from '../components/patrimony/ValuationModal';
import { useRealAssets } from '../hooks/useRealAssets';
import { useWallet } from '../contexts/WalletContext';
import { useToast } from '../contexts/ToastContext';
import { useDemoGuard } from '../hooks/useDemoGuard';
import type { RealAsset, RealAssetPayload } from '../services/realAssets';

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
    const [revaluing, setRevaluing] = useState<RealAsset | null>(null);
    const [deleting, setDeleting] = useState<RealAsset | null>(null);

    const openCreate = () => { setEditing(null); setFormOpen(true); };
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
                    <Button onClick={openCreate} className="shrink-0">
                        <Plus size={16} aria-hidden="true" /> <span className="hidden sm:inline">Adicionar bem</span>
                        <span className="sm:hidden">Bem</span>
                    </Button>
                </div>

                {isLoading ? (
                    <div className="space-y-4"><SkeletonCard className="h-48" /><SkeletonCard className="h-32" /></div>
                ) : isError ? (
                    <EmptyState title="Não foi possível carregar seu patrimônio" description="Verifique a conexão e tente de novo."
                        action={<Button variant="outline" onClick={() => refetch()}>Tentar de novo</Button>} />
                ) : (
                    <div className="space-y-6">
                        <PatrimonyHero totals={totals} composition={composition} privacy={isPrivacyMode} />
                        {assets.length === 0 ? (
                            <EmptyState icon={<House size={28} />} title="Nenhum bem cadastrado"
                                description="Adicione imóveis, veículos e outros bens para ver o seu patrimônio completo."
                                action={<Button onClick={openCreate}><Plus size={16} aria-hidden="true" /> Adicionar bem</Button>} />
                        ) : (
                            <section aria-label="Seus bens" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                                {assets.map((asset) => (
                                    <RealAssetCard key={asset.id} asset={asset} privacy={isPrivacyMode}
                                        onEdit={openEdit} onRevalue={setRevaluing} onDelete={setDeleting} />
                                ))}
                            </section>
                        )}
                    </div>
                )}
            </main>

            <RealAssetFormModal isOpen={formOpen} asset={editing} isSaving={create.isPending || update.isPending}
                onClose={closeForm} onSubmit={save} />
            <ValuationModal asset={revaluing} isSaving={addValuation.isPending} onClose={() => setRevaluing(null)} onSubmit={saveValuation} />
            <ConfirmModal isOpen={Boolean(deleting)} onClose={() => setDeleting(null)} onConfirm={confirmDelete}
                title="Excluir bem" isDestructive confirmText="Excluir"
                message={`"${deleting?.name ?? ''}" sai do seu patrimônio, com o histórico de valores. Isso não pode ser desfeito.`} />
        </div>
    );
};
