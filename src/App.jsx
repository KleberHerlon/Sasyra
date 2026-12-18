import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Login from './screens/Login';
import ResetPassword from './screens/ResetPassword';
import Dashboard from './screens/Dashboard';
import Plans from './screens/Plans';
import LegalPage from './screens/LegalPage';
import AdminMetrics from './screens/AdminMetrics';
import { supabase } from './lib/supabase';

function AuthRecoveryInterceptor() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const search = typeof window !== 'undefined' ? window.location.search : location.search;
    const hash = typeof window !== 'undefined' ? window.location.hash : location.hash;
    const combined = `${search || ''}${hash || ''}`;
    if (/type=recovery/i.test(combined) && location.pathname !== '/reset-password') {
      navigate(`/reset-password${search || ''}${hash || ''}`, {
        replace: true,
        state: { fromRecoveryEvent: true },
      });
    }
  }, [location.pathname, location.search, location.hash, navigate]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' && location.pathname !== '/reset-password') {
        navigate('/reset-password', {
          replace: true,
          state: { fromRecoveryEvent: true },
        });
      }
    });
    return () => subscription?.unsubscribe();
  }, [location.pathname, navigate]);

  return null;
}

export default function App() {
  // O app é publicado em dois destinos: sasyra.com.br (raiz, Cloudflare) e
  // GitHub Pages (subpasta /Sasyra). Detecta o basename em runtime para nunca
  // deixar o router sem rota casada (tela branca silenciosa).
  const basename =
    typeof window !== "undefined" && window.location.pathname.startsWith("/Sasyra")
      ? "/Sasyra"
      : "/";
  return (
    <BrowserRouter basename={basename}>
      <AuthRecoveryInterceptor />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/plans" element={<Plans />} />
        <Route path="/admin" element={<AdminMetrics />} />
        <Route path="/termos" element={<LegalPage type="terms" />} />
        <Route path="/terms" element={<LegalPage type="terms" />} />
        <Route path="/privacidade" element={<LegalPage type="privacy" />} />
        <Route path="/privacy" element={<LegalPage type="privacy" />} />
        <Route path="/consentimento" element={<LegalPage type="consent" />} />
        <Route path="/consent" element={<LegalPage type="consent" />} />
        <Route path="/" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
