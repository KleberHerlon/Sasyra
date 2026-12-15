import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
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

function parseRecoveryTokensFromUrl() {
  if (typeof window === 'undefined') return {};
  const query = new URLSearchParams(window.location.search || '');
  const hashRaw = (window.location.hash || '').replace(/^#/, '');
  const hash = new URLSearchParams(hashRaw);
  return {
    type: query.get('type') || hash.get('type') || '',
    tokenHash: query.get('token_hash') || '',
    code: query.get('code') || '',
    accessToken: hash.get('access_token') || query.get('access_token') || '',
    refreshToken: hash.get('refresh_token') || query.get('refresh_token') || '',
  };
}

function hasRecoveryParamsInUrl() {
  const { type, tokenHash, code, accessToken } = parseRecoveryTokensFromUrl();
  return Boolean(type === 'recovery' || tokenHash || code || accessToken);
}

export default function ResetPassword() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const fromRecoveryEvent = Boolean(location.state?.fromRecoveryEvent);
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

    const markReady = () => {
      if (!active) return;
      setSessionReady(true);
      setChecking(false);
      setError('');
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY' || ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session)) {
        markReady();
      }
    });

    async function bootstrapRecoverySession() {
      try {
        const { type, tokenHash, code, accessToken, refreshToken } = parseRecoveryTokensFromUrl();

        // 1. Token hash flow (?token_hash=...&type=recovery)
        if (tokenHash && type === 'recovery') {
          const { data, error: verifyErr } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: 'recovery',
          });
          if (!verifyErr && data?.session) {
            markReady();
            return;
          }
        }

        // 2. Existing session (auto-detected by Supabase client or transferred from AuthRecoveryInterceptor)
        const { data: initialData } = await supabase.auth.getSession();
        if (initialData?.session) {
          markReady();
          return;
        }

        // 3. PKCE code flow (?code=...)
        if (code) {
          const { data: codeData, error: codeErr } = await supabase.auth.exchangeCodeForSession(code);
          if (!codeErr && codeData?.session) {
            markReady();
            return;
          }
        }

        // 4. Implicit hash flow (#access_token=...&refresh_token=...&type=recovery)
        if (accessToken && refreshToken) {
          const { data: setData, error: setErr } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (!setErr && setData?.session) {
            markReady();
            return;
          }
        }

        if (hasRecoveryParamsInUrl() || fromRecoveryEvent) {
          fallbackTimer = setTimeout(async () => {
            if (!active) return;
            const { data: retryData } = await supabase.auth.getSession().catch(() => ({ data: null }));
            if (!active) return;
            if (retryData?.session) {
              markReady();
            } else {
              setChecking(false);
            }
          }, 1500);
        } else {
          setChecking(false);
        }
      } catch {
        if (active) setChecking(false);
      }
    }

    bootstrapRecoverySession();

    return () => {
      active = false;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      subscription?.unsubscribe();
    };
  }, [fromRecoveryEvent]);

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
