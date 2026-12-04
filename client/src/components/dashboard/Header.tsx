
import React from 'react';
import {
  ShieldCheck, LayoutGrid, Wallet, Bot,
  GraduationCap, LogOut, User as UserIcon, Crown, Settings, BarChart3,
  Radar, Calculator, Target, ChevronRight, ChevronDown, Sun, Moon, Anchor, House
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useTheme } from '../../contexts/ThemeContext';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useWallet } from '../../contexts/WalletContext';
import { PlanBadge } from '../ui/PlanBadge';
import { PrivacyToggle } from '../ui/PrivacyToggle';
import { NotificationBell } from './NotificationBell';
import { WalletSwitcher } from '../wallet/WalletSwitcher';
import { HOME_ROUTE, TERMINAL_ROUTE } from '../../config/homeRoute';
import { supportService } from '../../services/support';

export const Header: React.FC = () => {
  const { user, logout } = useAuth();
  const { isPrivacyMode, togglePrivacyMode } = useWallet();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const getActiveTab = () => {
      const path = location.pathname;
      if (path.includes('/dashboard')) return 'terminal';
      if (path.includes('/wallet')) return 'wallet';
      if (path.includes('/goals')) return 'goals';
      if (path.includes('/buy-and-hold')) return 'buy-and-hold';
      if (path.includes('/research')) return 'research';
      if (path.includes('/radar')) return 'radar';
      if (path.includes('/indicators')) return 'indicators';
      if (path.includes('/calculadora')) return 'calculadora';
      if (path.includes('/courses')) return 'courses';
      if (path.includes('/pricing')) return 'pricing';
      if (path.includes('/admin')) return 'admin';
      return '';
  };

  const activeTab = getActiveTab();
  const isAdmin = user?.role === 'ADMIN';

  // Fila de suporte no botão Admin. Só consulta para quem é admin — para o
  // usuário comum a rota devolveria 403 a cada 2 minutos.
  const { data: supportSummary } = useQuery({
    queryKey: ['support', 'admin', 'summary'],
    queryFn: supportService.adminSummary,
    enabled: isAdmin,
    refetchInterval: 120_000,
    staleTime: 60_000,
  });
  const supportWaiting = supportSummary?.waiting ?? 0;

  return (
    <>
    {/* (X2) Skip link: 1º foco do Tab pula a navegação e vai ao conteúdo. */}
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[200] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-blue-600 focus:text-white focus:font-bold focus:shadow-lg"
    >
      Pular para o conteúdo
    </a>
    <nav className="app-header border-b border-slate-800 backdrop-blur-[14px] sticky top-0 z-50 pt-[env(safe-area-inset-top)]">
      <div className="max-w-[1360px] mx-auto px-4 md:px-6 h-14 flex items-center justify-between">
        <div className="flex items-center gap-6">
           {/* A logo leva para a CASA — e a casa é a Carteira (config/homeRoute). */}
           <Link to={HOME_ROUTE} className="flex items-center gap-2 cursor-pointer">
              <div className="w-6 h-6 bg-blue-600 flex items-center justify-center rounded-md shadow-lg shadow-blue-600/20">
                 <ShieldCheck size={14} className="text-white" />
              </div>
              <span className="text-sm font-bold tracking-tight text-slate-200">VÉRTICE</span>
              {user && <PlanBadge plan={user.plan} className="ml-1" showIcon={false} />}
           </Link>
           
           {/* Main Links com ID para o Tutorial. Agrupados em submenus (hover/foco)
               p/ enxugar o topo: Carteira (sua grana), Análise (descoberta), Ferramentas. */}
           <div id="tour-nav-links" className="hidden xl:flex items-center gap-1">
              {/* Carteira primeiro: é a casa do app. O Terminal não sai do menu —
                  só deixa de ser a primeira coisa que o usuário vê e clica. */}
              <NavGroup
                label="Carteira"
                icon={<Wallet size={16} />}
                currentPath={location.pathname}
                onNavigate={navigate}
                items={[
                  { to: HOME_ROUTE, label: 'Carteira', icon: <Wallet size={14} /> },
                  { to: '/goals',   label: 'Metas',    icon: <Target size={14} /> },
                  { to: '/patrimonio', label: 'Patrimônio', icon: <House size={14} /> },
                ]}
              />

              <Link to={TERMINAL_ROUTE}>
                <NavLink icon={<LayoutGrid size={16} />} label="Terminal" active={activeTab === 'terminal'} />
              </Link>

              <NavGroup
                label="Análise"
                icon={<Bot size={16} />}
                currentPath={location.pathname}
                onNavigate={navigate}
                items={[
                  { to: '/research',   label: 'Research',     icon: <Bot size={14} /> },
                  { to: '/buy-and-hold', label: 'Buy-and-Hold', icon: <Anchor size={14} /> },
                  { to: '/radar',      label: 'Radar',        icon: <Radar size={14} /> },
                  { to: '/indicators', label: 'Indicadores',  icon: <BarChart3 size={14} /> },
                ]}
              />

              <NavGroup
                label="Ferramentas"
                icon={<Calculator size={16} />}
                currentPath={location.pathname}
                onNavigate={navigate}
                items={[
                  { to: '/calculadora', label: 'Calculadora', icon: <Calculator size={14} /> },
                  { to: '/courses',     label: 'Cursos',      icon: <GraduationCap size={14} /> },
                ]}
              />

              <Link to="/pricing">
                 <NavLink icon={<Crown size={16} />} label="Planos" active={activeTab === 'pricing'} />
              </Link>

              {isAdmin && (
                  <Link to="/admin">
                     <div className={`
                        relative flex items-center gap-[7px] px-2.5 py-[7px] rounded-lg text-[13px] leading-4 font-bold transition-all cursor-pointer ml-2
                        ${activeTab === 'admin'
                            ? 'bg-indigo-900/50 text-indigo-300 border border-indigo-700/50 shadow-sm'
                            : 'text-indigo-400 hover:text-indigo-300 hover:bg-indigo-900/20 border border-transparent'}
                     `}>
                        <Settings size={16} />
                        Admin
                        {/* Ticket esperando resposta. Fora do painel não há outro
                            aviso — não mandamos e-mail de ticket novo —, então é
                            aqui que o número precisa aparecer. */}
                        {supportWaiting > 0 && (
                           <span
                              title={`${supportWaiting} ticket(s) de suporte aguardando`}
                              className="min-w-[16px] h-4 px-1 rounded-full bg-blue-500 text-[9px] font-black text-white flex items-center justify-center"
                           >
                              {supportWaiting}
                           </span>
                        )}
                     </div>
                  </Link>
              )}
           </div>
        </div>

        <div className="flex items-center gap-2">

           {/* Seletor de carteira ativa (Fase 2) — oculto em modo demo. */}
           <div className="hidden xl:block">
             <WalletSwitcher />
           </div>

           <div className="h-4 w-px bg-slate-800 hidden xl:block"></div>

           {/* Notification Bell + Privacy Toggle + Theme Toggle */}
           <div className="flex items-center gap-1">
               <NotificationBell />
               <PrivacyToggle isPrivacyMode={isPrivacyMode} onToggle={togglePrivacyMode} />
               <button
                 onClick={toggleTheme}
                 className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors"
                 title={theme === 'dark' ? "Ativar modo claro" : "Ativar modo escuro"}
                 aria-label={theme === 'dark' ? "Ativar modo claro" : "Ativar modo escuro"}
               >
                 {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
               </button>
           </div>

           <div className="h-4 w-px bg-slate-800 hidden sm:block"></div>

           {/* User Info */}
           <div className="flex items-center gap-3">
              {/* Relógio desativado — manter código para reativação futura.
                  Ao reativar, restaurar também o que sustentava este bloco e foi
                  removido junto: o import de `Clock` (lucide-react), o estado
                  `const [time, setTime] = useState(new Date())` e o efeito com
                  `setInterval(() => setTime(new Date()), 1000)`. Ficaram fora
                  porque, com o JSX comentado, o intervalo seguia re-renderizando
                  o header inteiro uma vez por segundo sem nada exibir.
              <div className="hidden xl:flex items-center gap-2 text-slate-400 bg-slate-900/50 px-2 py-1 rounded border border-slate-800/50">
                <Clock size={12} />
                <span className="text-[10px] font-mono font-medium">
                    {time.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              */}

              <Link
                to="/profile"
                title="Abrir meu perfil"
                aria-label="Abrir meu perfil"
                className="hidden sm:flex items-center gap-2 group cursor-pointer pl-1 pr-2 py-1 rounded-lg border border-transparent hover:border-slate-700 hover:bg-slate-800/60 transition-colors"
              >
                  <div className="w-7 h-7 rounded-full bg-blue-600/20 border border-blue-600/40 flex items-center justify-center text-blue-300 group-hover:bg-blue-600/30 transition-colors shrink-0 overflow-hidden">
                      {user?.avatar ? (
                        <img src={user.avatar} alt="Foto de perfil" className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-[11px] font-black uppercase">{user?.name?.trim()?.charAt(0) || <UserIcon size={12} />}</span>
                      )}
                  </div>
                  {/* Nome só a partir de 2xl: com ele sempre visível o conteúdo do header
                      somava ~1300px e estourava a largura em telas de 1280px (o botão Sair
                      e o seletor de carteira ficavam fora da tela). O avatar continua
                      levando ao perfil em qualquer largura. */}
                  <div className="hidden 2xl:block text-right leading-tight">
                      <p className="text-xs font-bold text-slate-300 group-hover:text-white transition-colors whitespace-nowrap">
                          {user?.name}
                      </p>
                      <p className="text-[10px] text-emerald-500 font-mono">ONLINE</p>
                  </div>
                  <ChevronRight size={14} className="hidden 2xl:block text-slate-600 group-hover:text-blue-400 transition-colors shrink-0" />
              </Link>
              
              <button
                onClick={handleLogout}
                className="hidden sm:inline-flex min-h-[40px] min-w-[40px] items-center justify-center hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors"
                title="Sair"
                aria-label="Sair"
              >
                  <LogOut size={16} />
              </button>
           </div>
        </div>
      </div>
      {/* Navegação mobile agora vive na BottomNav (barra inferior). */}
    </nav>
    </>
  );
};

const NavLink = ({ icon, label, active = false }: { icon: React.ReactNode, label: string, active?: boolean }) => (
    <div className={`
        flex items-center gap-[7px] px-2.5 py-[7px] rounded-lg text-[13px] leading-4 font-semibold transition-all cursor-pointer
        ${active ? 'bg-slate-800 text-white shadow-sm border border-slate-700/50' : 'text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent'}
    `}>
        {icon}
        {label}
    </div>
);

interface NavItem { to: string; label: string; icon: React.ReactNode; }

/**
 * Grupo de navegação com submenu que abre no hover (e no foco por teclado, via
 * group-focus-within). O gatilho navega para o 1º item ao clicar; fica "ativo"
 * quando a rota atual pertence a qualquer item do grupo. O `pt-2` do painel serve
 * de ponte invisível p/ o mouse não perder o hover ao descer do gatilho ao menu.
 */
const NavGroup = ({ label, icon, items, currentPath, onNavigate }: {
    label: string;
    icon: React.ReactNode;
    items: NavItem[];
    currentPath: string;
    onNavigate: (to: string) => void;
}) => {
    const isOn = (to: string) => currentPath === to || currentPath.startsWith(`${to}/`);
    const active = items.some((i) => isOn(i.to));

    return (
        <div className="relative group">
            <button
                type="button"
                onClick={() => onNavigate(items[0].to)}
                aria-haspopup="menu"
                className={`
                    flex items-center gap-[7px] px-2.5 py-[7px] rounded-lg text-[13px] leading-4 font-semibold transition-all cursor-pointer
                    ${active ? 'bg-slate-800 text-white shadow-sm border border-slate-700/50' : 'text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent'}
                `}
            >
                {icon}
                {label}
                <ChevronDown size={12} className="opacity-70 transition-transform duration-200 group-hover:rotate-180" />
            </button>

            <div className="absolute left-0 top-full pt-2 min-w-[13rem] z-50 opacity-0 invisible -translate-y-1 transition-all duration-150 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:visible group-focus-within:translate-y-0">
                <div className="bg-card border border-slate-800 rounded-xl shadow-2xl p-1.5 flex flex-col gap-0.5">
                    {items.map((it) => (
                        <Link
                            key={it.to}
                            to={it.to}
                            aria-current={isOn(it.to) ? 'page' : undefined}
                            className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${isOn(it.to) ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800/60'}`}
                        >
                            <span className={isOn(it.to) ? 'text-blue-400' : 'text-slate-500'}>{it.icon}</span>
                            {it.label}
                        </Link>
                    ))}
                </div>
            </div>
        </div>
    );
};
