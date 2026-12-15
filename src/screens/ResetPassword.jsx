import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import SasyraLogo from '../components/SasyraLogo';
import LanguageSwitcher from '../components/LanguageSwitcher';
import { applyTheme, getInitialTheme } from '../utils/theme';
import { supabase } from '../lib/supabase';
import './Login.css';

function hasRecoveryParamsInUrl() {
  if (typeof window === 'undefined') return false;
  const combined = `${window.location.search || ''}${window.location.hash || ''}`;
  return /type=recovery|access_token=|code=/i.test(combined);
}

export default function ResetPassword() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [theme, setTheme] = useState(getInitialTheme);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [checking, setChecking] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    let fallbackTimer = null;

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY' || ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session)) {
        setSessionReady(true);
        setChecking(false);
        setError('');
      }
    });

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        if (data?.session) {
          setSessionReady(true);
          setChecking(false);
          return;
        }
        if (hasRecoveryParamsInUrl()) {
          // Aguarda breve janela para troca de token PKCE/hash pelo cliente Supabase
          fallbackTimer = setTimeout(() => {
            if (!active) return;
            setChecking(false);
          }, 1500);
        } else {
          setChecking(false);
        }
      })
      .catch(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      subscription?.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (password.length < 6) {
      setError(t('auth.errPasswordLength'));
      return;
    }

    if (password !== confirmPassword) {
      setError(t('auth.errPasswordMismatch'));
      return;
    }

    setLoading(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr) throw updateErr;

      const updatedMsg = t('auth.msgPasswordUpdated');
      setSuccessMsg(updatedMsg);
      await supabase.auth.signOut().catch(() => {});
      navigate('/login', { replace: true, state: { successMsg: updatedMsg } });
    } catch (err) {
      setError(err?.message || t('auth.errResetUpdateGeneric'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page-container">
      <div className="bg-effects">
        <div className="primary-glow glow-1" />
        <div className="primary-glow glow-2" />
      </div>

      <header className="login-topbar">
        <SasyraLogo size="md" />
        <div className="login-top-controls">
          <LanguageSwitcher />
          <button
            type="button"
            className="login-theme-toggle"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            title={theme === 'dark' ? t('dashboard.themeToLight') : t('dashboard.themeToDark')}
            aria-label={theme === 'dark' ? t('dashboard.themeToLight') : t('dashboard.themeToDark')}
          >
            {theme === 'dark' ? <Sun size={16} strokeWidth={1.75} /> : <Moon size={16} strokeWidth={1.75} />}
          </button>
        </div>
      </header>

      <main className="login-landing-main" style={{ justifyContent: 'center' }}>
        <div className="login-auth-column" style={{ width: '100%', maxWidth: 440, margin: '0 auto' }}>
          <section className="glass-panel">
            <div className="welcome-section">
              <h1 className="welcome-title">{t('auth.titleResetPassword')}</h1>
              <p className="welcome-subtitle">{t('auth.subtitleResetPassword')}</p>
            </div>

            {checking && (
              <div className="auth-alert" role="status">
                <Loader2 size={16} strokeWidth={1.75} className="animate-spin" style={{ flexShrink: 0 }} />
                <span>{t('auth.verifyingResetLink')}</span>
              </div>
            )}

            {error && (
              <div className="auth-alert auth-alert-error" role="alert">
                <AlertCircle size={16} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="auth-alert auth-alert-success" role="status">
                <CheckCircle2 size={16} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{successMsg}</span>
              </div>
            )}

            {!checking && !sessionReady && (
              <div className="auth-alert auth-alert-error" role="alert">
                <AlertCircle size={16} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{t('auth.errResetSessionInvalid')}</span>
              </div>
            )}

            {!checking && sessionReady && (
              <form className="login-form" onSubmit={handleSubmit} autoComplete="off">
                <div className="input-container">
                  <label className="input-label" htmlFor="new-password">{t('auth.fieldNewPassword')}</label>
                  <div className="input-glass">
                    <Lock size={16} strokeWidth={1.75} className="input-icon" />
                    <input
                      className="input-field"
                      id="new-password"
                      name="new-password"
                      type="password"
                      placeholder="••••••••"
                      minLength={6}
                      required
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                </div>

                <div className="input-container">
                  <label className="input-label" htmlFor="confirm-password">{t('auth.fieldConfirmPassword')}</label>
                  <div className="input-glass">
                    <Lock size={16} strokeWidth={1.75} className="input-icon" />
                    <input
                      className="input-field"
                      id="confirm-password"
                      name="confirm-password"
                      type="password"
                      placeholder="••••••••"
                      minLength={6}
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </div>
                </div>

                <button className="submit-btn" type="submit" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 size={16} strokeWidth={1.75} className="animate-spin" />{' '}
                      {t('auth.loadingResetPassword')}
                    </>
                  ) : (
                    <>
                      {t('auth.submitResetPassword')}
                      <ArrowRight size={16} strokeWidth={1.75} />
                    </>
                  )}
                </button>
              </form>
            )}

            <div className="auth-recovery-footer">
              <Link to="/login" className="text-link-btn" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ArrowLeft size={14} strokeWidth={1.75} /> {t('auth.backToLogin')}
              </Link>
            </div>
          </section>

          <footer className="login-footer">
            <div className="footer-badge">
              <ShieldCheck size={14} strokeWidth={1.75} style={{ color: 'var(--emerald)' }} />
              <span className="footer-text">{t('auth.footerSecurity')}</span>
            </div>
          </footer>
        </div>
      </main>
    </div>
  );
}
