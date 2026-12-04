
import React, { Suspense, lazy, PropsWithChildren } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';

import { AuthLayout } from './components/layout/AuthLayout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { AdminRoute } from './components/auth/AdminRoute'; 
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { WalletProvider } from './contexts/WalletContext';
import { ToastProvider } from './contexts/ToastContext';
import { ConfirmProvider } from './hooks/useConfirm';
import { DemoProvider } from './contexts/DemoContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { TutorialOverlay } from './components/tutorial/TutorialOverlay';
import { BottomNav } from './components/layout/BottomNav';
import { SupportWidget } from './components/support/SupportWidget';
import { InstallPrompt } from './components/pwa/InstallPrompt';
import { ReloadPrompt } from './components/pwa/ReloadPrompt';
import { homeRouteFor } from './config/homeRoute';

import { Landing } from './pages/Landing';
import { CookieNotice } from './components/ui/CookieNotice';
import { FunnelTracker } from './components/analytics/FunnelTracker';

// Telas de entrada (auth, termos, retorno do checkout) fora do pacote inicial: o
// visitante da landing — a única rota eager, porque é pré-renderizada — não paga
// por elas. /terms também é pré-renderizada, mas o HTML estático já cobre o
// primeiro paint enquanto o chunk chega.
const Login = lazy(() => import('./pages/Login').then(module => ({ default: module.Login })));
const Register = lazy(() => import('./pages/Register').then(module => ({ default: module.Register })));
const Terms = lazy(() => import('./pages/Terms').then(module => ({ default: module.Terms })));
const Privacy = lazy(() => import('./pages/Privacy').then(module => ({ default: module.Privacy })));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword').then(module => ({ default: module.ForgotPassword })));
const ResetPassword = lazy(() => import('./pages/ResetPassword').then(module => ({ default: module.ResetPassword })));
const CheckoutSuccess = lazy(() => import('./pages/CheckoutSuccess').then(module => ({ default: module.CheckoutSuccess })));

const Dashboard = lazy(() => import('./pages/Dashboard').then(module => ({ default: module.Dashboard })));
const Profile = lazy(() => import('./pages/Profile').then(module => ({ default: module.Profile })));
const Pricing = lazy(() => import('./pages/Pricing').then(module => ({ default: module.Pricing }))); 
const Wallet = lazy(() => import('./pages/Wallet').then(module => ({ default: module.Wallet })));
const Research = lazy(() => import('./pages/Research').then(module => ({ default: module.Research })));
const BuyAndHold = lazy(() => import('./pages/BuyAndHold').then(module => ({ default: module.BuyAndHold })));
const RadarPage = lazy(() => import('./pages/Radar').then(module => ({ default: module.RadarPage }))); // Nova
const Courses = lazy(() => import('./pages/Courses').then(module => ({ default: module.Courses })));
const CoursePlayer = lazy(() => import('./pages/CoursePlayer').then(module => ({ default: module.CoursePlayer })));
const Indicators = lazy(() => import('./pages/Indicators').then(module => ({ default: module.Indicators })));
const Calculator = lazy(() => import('./pages/Calculator').then(module => ({ default: module.Calculator })));
const Goals = lazy(() => import('./pages/Goals').then(module => ({ default: module.Goals })));
const Patrimony = lazy(() => import('./pages/Patrimony').then(module => ({ default: module.Patrimony })));
const Comparator = lazy(() => import('./pages/Comparator').then(module => ({ default: module.Comparator })));
const PublicWallet = lazy(() => import('./pages/PublicWallet').then(module => ({ default: module.PublicWallet })));
const Chinelada = lazy(() => import('./pages/Chinelada').then(module => ({ default: module.Chinelada })));
const AdminPanel = lazy(() => import('./pages/admin/AdminPanel').then(module => ({ default: module.AdminPanel })));
const Support = lazy(() => import('./pages/Support'));

const PageLoader = () => (
  <div className="fixed inset-0 bg-deep flex items-center justify-center z-[9999]">
    <div className="relative flex flex-col items-center">
      <div className="absolute inset-0 bg-blue-600/20 blur-[100px] rounded-full animate-pulse"></div>
      <div className="relative z-10 w-20 h-20 flex items-center justify-center mb-8">
        <div className="absolute inset-0 border border-blue-500/30 rounded-2xl rotate-45 animate-[spin_10s_linear_infinite]"></div>
        <div className="absolute inset-0 border border-indigo-500/30 rounded-2xl -rotate-12 animate-[spin_15s_linear_infinite_reverse] scale-90"></div>
        <ShieldCheck className="w-10 h-10 text-white animate-pulse" />
      </div>
      <div className="w-32 h-1 bg-slate-800 rounded-full overflow-hidden relative z-10">
        <div className="h-full bg-gradient-to-r from-blue-600 to-indigo-500 animate-[pulse_1.5s_ease-in-out_infinite] w-full"></div>
      </div>
      <p className="mt-4 text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em] animate-fade-in">Carregando Terminal</p>
    </div>
  </div>
);

const Lazy: React.FC<PropsWithChildren> = ({ children }) => (
  <Suspense fallback={<PageLoader />}>{children}</Suspense>
);

const PublicOnlyRoute: React.FC<PropsWithChildren> = ({ children }) => {
  const { isAuthenticated, isLoading, user } = useAuth();
  if (isLoading) return <PageLoader />;
  if (isAuthenticated) return <Navigate to={homeRouteFor(user)} replace />;
  return <>{children}</>;
};

// Erro de uma página fica na página: o global (tela cheia) derrubava até a
// navegação. Chave = rota, então sair pela navegação inferior já limpa o erro.
const RouteErrorBoundary: React.FC<PropsWithChildren> = ({ children }) => {
  const { pathname } = useLocation();
  const { user } = useAuth();
  return (
    <ErrorBoundary scope="page" resetKey={pathname} homeHref={homeRouteFor(user)}>
      {children}
    </ErrorBoundary>
  );
};

const ProtectedAppLayout = () => {
  return (
    <ProtectedRoute>
      <DemoProvider>
        <WalletProvider>
          <TutorialOverlay />
          <RouteErrorBoundary>
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          </RouteErrorBoundary>
          <BottomNav />
          {/* Porta de entrada do atendimento: sempre à mão, em qualquer tela
              logada. Some sozinho na rota /suporte, onde a central já está aberta. */}
          <SupportWidget />
        </WalletProvider>
      </DemoProvider>
    </ProtectedRoute>
  );
};

/**
 * A vitrine de planos precisa ser visível SEM login — era a porta fechada que
 * obrigava o visitante a criar conta só para descobrir o preço, e que deixava a
 * página invisível para busca.
 *
 * Quem já está logado continua recebendo exatamente a casca de hoje (carteira,
 * tutorial, navegação inferior); o visitante recebe a página nua. Publicar a
 * rota fora do layout protegido para todo mundo tiraria a navegação de quem já
 * é cliente — a página é a mesma, o entorno é que muda com a audiência.
 */
const PricingLayout = () => {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <PageLoader />;
  if (isAuthenticated) return <ProtectedAppLayout />;
  return <Suspense fallback={<PageLoader />}><Outlet /></Suspense>;
};

export default function App() {
  return (
    <ThemeProvider>
    <ErrorBoundary>
    <ToastProvider>
      <ConfirmProvider>
      <ReloadPrompt />
      <AuthProvider>
        {/* future flags da v6: adotam desde já o comportamento da v7 (startTransition
            nos updates de rota e resolução de rota relativa dentro de splat), o que
            silencia os warnings de deprecação e evita surpresa no upgrade. */}
        {/* v7: os comportamentos das flags v7_startTransition/v7_relativeSplatPath viraram o padrão. */}
        <BrowserRouter>
          <CookieNotice />
          {/* Origem da visita + página vista por rota. Nada é enviado ao Google
              sem consentimento; a origem fica só na sessão até o cadastro. */}
          <FunnelTracker />
          {/* Dentro do Router: usa useLocation p/ não cobrir o CTA das telas de auth. */}
          <InstallPrompt />
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/chinelada" element={<Suspense fallback={<PageLoader />}><Chinelada /></Suspense>} />

            {/* (C4) Carteira pública — leitura, sem auth. Fora dos layouts protegidos.
                Renderiza a MESMA página Carteira (WalletView) em modo leitura, então
                precisa do DemoProvider que os componentes dela consomem; sem usuário
                logado ele fica inerte (isDemoMode nunca liga). */}
            <Route path="/p/:token" element={
              <Suspense fallback={<PageLoader />}>
                <DemoProvider><PublicWallet /></DemoProvider>
              </Suspense>
            } />


            <Route element={<AuthLayout />}>
              <Route path="/login" element={<PublicOnlyRoute><Lazy><Login /></Lazy></PublicOnlyRoute>} />
              <Route path="/register" element={<PublicOnlyRoute><Lazy><Register /></Lazy></PublicOnlyRoute>} />
              <Route path="/terms" element={<Lazy><Terms /></Lazy>} />
              <Route path="/privacy" element={<Lazy><Privacy /></Lazy>} />
              <Route path="/forgot-password" element={<Lazy><ForgotPassword /></Lazy>} />
              <Route path="/reset-password" element={<Lazy><ResetPassword /></Lazy>} />
            </Route>

            {/* Vitrine pública: mesma página, entorno conforme a audiência. */}
            <Route element={<PricingLayout />}>
              <Route path="/pricing" element={<Pricing />} />
            </Route>

            <Route element={<ProtectedAppLayout />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/wallet" element={<Wallet />} />
              <Route path="/goals" element={<Goals />} />
              <Route path="/patrimonio" element={<Patrimony />} />
              <Route path="/research" element={<Research />} />
              {/* Estratégia âncora (BUY_AND_HOLD) — irmã do /research, não substituta.
                  O gate real é do backend (research_general, PRO+); a página só esconde. */}
              <Route path="/buy-and-hold" element={<BuyAndHold />} />
              <Route path="/comparador" element={<Comparator />} />
              <Route path="/radar" element={<RadarPage />} /> {/* Rota Nova */}
              <Route path="/indicators" element={<Indicators />} />
              <Route path="/calculadora" element={<Calculator />} />
              <Route path="/courses" element={<Courses />} />
              <Route path="/courses/:courseId" element={<CoursePlayer />} />
              <Route path="/profile" element={<Profile />} />
              {/* Fora do menu de propósito: a entrada do dia a dia é o botão
                  flutuante. Esta rota existe para o link do e-mail de resposta
                  ter onde aterrissar (`/suporte?ticket=VT-0042`). */}
              <Route path="/suporte" element={<Support />} />
              
              <Route path="/admin" element={
                  <AdminRoute>
                      <AdminPanel />
                  </AdminRoute>
              } />
            </Route>

            {/* Checkout ocorre exclusivamente no Mercado Pago. Mantemos esta rota
                apenas para não quebrar links antigos para a antiga tela simulada. */}
            <Route path="/checkout" element={<Navigate to="/pricing" replace />} />
            <Route path="/checkout/success" element={<ProtectedRoute><Lazy><CheckoutSuccess /></Lazy></ProtectedRoute>} />
            
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
      </ConfirmProvider>
    </ToastProvider>
    </ErrorBoundary>
    </ThemeProvider>
  );
}
