import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutGrid, Wallet, Bot, Radar, MoreHorizontal,
  BarChart3, Calculator, GraduationCap, Crown, User as UserIcon, Settings, LogOut, X, Target, GitCompare,
  Anchor, House,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useDemo } from '../../contexts/DemoContext';
import { HOME_ROUTE, TERMINAL_ROUTE } from '../../config/homeRoute';

/**
 * (M1/M2) Barra de navegação inferior — visível abaixo de xl (`xl:hidden`).
 * O corte é xl (e não md) porque o header do topo precisa de ~1300px: entre
 * 768 e 1279 ele estourava a largura e escondia Sair/perfil/seletor de carteira.
 *
 * Padrão de apps financeiros: os 4 destinos principais ficam ao alcance do
 * polegar e o botão "Mais" abre um bottom sheet com os destinos secundários
 * (+ Sair). Substitui o drawer hambúrguer do Header no mobile.
 */
// Carteira primeiro, no polegar: é a casa do app (ver config/homeRoute).
const PRIMARY = [
  { to: HOME_ROUTE, label: 'Carteira', icon: Wallet },
  { to: TERMINAL_ROUTE, label: 'Terminal', icon: LayoutGrid },
  // Mesmo robô do menu Análise no desktop: o Research é o mesmo destino nas
  // duas larguras e trocar de ícone entre elas fazia parecer outra seção.
  { to: '/research', label: 'Research', icon: Bot },
  { to: '/radar', label: 'Radar', icon: Radar },
];

export const BottomNav: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { isDemoMode } = useDemo();
  const [moreOpen, setMoreOpen] = useState(false);

  const path = location.pathname;
  const isActive = (to: string) => path === to || path.startsWith(`${to}/`);

  const secondary = [
    // Estratégia âncora — mora ao lado do Research no desktop; no mobile entra
    // no "Mais" porque a barra principal só comporta quatro destinos.
    { to: '/buy-and-hold', label: 'Buy-and-Hold', icon: Anchor },
    { to: '/goals', label: 'Metas', icon: Target },
    { to: '/patrimonio', label: 'Patrimônio', icon: House },
    { to: '/comparador', label: 'Comparar', icon: GitCompare, disabled: true },
    { to: '/indicators', label: 'Indicadores', icon: BarChart3 },
    { to: '/calculadora', label: 'Calculadora', icon: Calculator },
    { to: '/courses', label: 'Cursos', icon: GraduationCap },
    { to: '/pricing', label: 'Planos', icon: Crown },
    { to: '/profile', label: 'Meu Perfil', icon: UserIcon },
    ...(user?.role === 'ADMIN' ? [{ to: '/admin', label: 'Admin', icon: Settings }] : []),
  ];

  // "Mais" fica ativo quando estamos em qualquer destino secundário.
  const moreActive = secondary.some((s) => isActive(s.to));

  const handleLogout = async () => {
    setMoreOpen(false);
    await logout();
    navigate('/login');
  };

  return (
    <>
      {moreOpen && (
        <div className="xl:hidden fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Mais opções">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" role="presentation" onClick={() => setMoreOpen(false)} />
          <div className="absolute bottom-0 inset-x-0 bg-card border-t border-slate-800 rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] animate-fade-in">
            <div className="flex items-center justify-between mb-4">
              <span className="text-sm font-bold text-slate-200">Mais opções</span>
              <button
                onClick={() => setMoreOpen(false)}
                aria-label="Fechar"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-w-xl mx-auto">
              {secondary.map(({ to, label, icon: Icon, disabled }) => (
                disabled ? (
                  <div
                    key={to}
                    title="Em breve"
                    className="flex flex-col items-center justify-center gap-1.5 rounded-xl py-4 text-[11px] font-medium border transition-colors min-h-[72px] bg-base text-slate-600 border-slate-800/50 opacity-50 cursor-not-allowed"
                  >
                    <Icon size={20} />
                    {label}
                  </div>
                ) : (
                  <Link
                    key={to}
                    to={to}
                    onClick={() => setMoreOpen(false)}
                    className={`flex flex-col items-center justify-center gap-1.5 rounded-xl py-4 text-[11px] font-medium border transition-colors min-h-[72px]
                      ${isActive(to)
                        ? 'bg-slate-800 text-white border-slate-700/50'
                        : 'bg-base text-slate-300 border-slate-800 hover:bg-elevated'}`}
                  >
                    <Icon size={20} />
                    {label}
                  </Link>
                )
              ))}
            </div>

            <button
              onClick={handleLogout}
              className="mt-3 w-full max-w-xl mx-auto flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-red-400 bg-red-900/10 border border-red-900/30 hover:bg-red-900/20 transition-colors"
            >
              <LogOut size={16} /> Sair
            </button>
          </div>
        </div>
      )}

      <nav
        id="tour-nav-mobile"
        className={`xl:hidden fixed bottom-0 inset-x-0 app-bottomnav backdrop-blur-md border-t border-slate-800/60 pb-[env(safe-area-inset-bottom)] ${isDemoMode ? 'z-[100]' : 'z-50'}`}
        aria-label="Navegação principal"
      >
        {/* max-w: em tablet/laptop pequeno (até xl) os 5 destinos ficariam esparramados
            por toda a largura; centralizados mantêm a proporção de app. */}
        <div className="flex items-stretch justify-around h-16 max-w-xl mx-auto">
          {PRIMARY.map(({ to, label, icon: Icon }) => {
            const active = isActive(to);
            return (
              <Link
                key={to}
                to={to}
                className={`flex flex-1 flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors
                  ${active ? 'text-blue-400' : 'text-slate-500 hover:text-slate-300'}`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={20} strokeWidth={active ? 2.5 : 2} />
                {label}
              </Link>
            );
          })}
          <button
            onClick={() => setMoreOpen(true)}
            className={`flex flex-1 flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors
              ${moreActive ? 'text-blue-400' : 'text-slate-500 hover:text-slate-300'}`}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
          >
            <MoreHorizontal size={20} strokeWidth={moreActive ? 2.5 : 2} />
            Mais
          </button>
        </div>
      </nav>
    </>
  );
};
