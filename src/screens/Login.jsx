import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  BadgeCheck,
  Bone,
  Brain,
  CheckCircle2,
  Clock,
  FileCheck2,
  Headphones,
  HeartPulse,
  Layers,
  Loader2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  User,
  Video,
} from 'lucide-react';
import SasyraLogo from '../components/SasyraLogo';
import LanguageSwitcher from '../components/LanguageSwitcher';
import SupportModal from '../components/SupportModal';
import InstagramLink from '../components/InstagramLink';
import LandingCarousel from '../components/LandingCarousel';
import { SITE_COMPANY, SITE_EMAILS, SITE_MAILTO } from '../config/site';
import { applyTheme, getInitialTheme } from '../utils/theme';
import { getProfile } from '../data/supabaseService';
import { supabase } from '../lib/supabase';
import { trackSignUp } from '../utils/analytics';
import { trackActivationEvent } from '../data/activationEvents';
import './Login.css';

function isSupabaseConfigured() {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  return Boolean(
    url &&
    url !== 'https://sua-url-supabase.supabase.co' &&
    key &&
    key !== 'sua-anon-key-aqui'
  );
}

function persistLocalSession({ nome, email, crefito, id, lgpdConsentAt }) {
  try {
    localStorage.setItem('sasyra_module', 'fisioterapia');
    localStorage.setItem(
      'sasyra_auth_user',
      JSON.stringify({
        id: id || email,
        nome: nome || email?.split('@')[0] || 'Fisioterapeuta',
        email,
        crefito: crefito || '',
        prof: 'fisio',
        loggedAt: new Date().toISOString(),
        ...(lgpdConsentAt ? { lgpdConsentAt, termsVersion: SITE_COMPANY.termsVersion } : {}),
      })
    );
  } catch {}
}

function initTrialSubscriptionIfMissing() {
  try {
    const existing = localStorage.getItem('sasyra_subscription');
    if (existing) return;
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    localStorage.setItem(
      'sasyra_subscription',
      JSON.stringify({
        plan: 'trial',
        startDate: now.toISOString(),
        nextBilling: null,
        billing: 'monthly',
        invoices: [],
        extraUsers: [],
        aiAnalysesUsed: 0,
        trialEvaluationsUsed: 0,
        aiPeriodStart: monthKey,
        aiExpansion: null,
        clinicId: null,
        unlockedModules: [],
      })
    );
  } catch {}
}

function translateAuthError(err, t) {
  const msg = String(err?.message || '');
  const code = String(err?.code || '');
  if (/invalid login credentials/i.test(msg) || code === 'invalid_credentials') {
    return t('auth.errInvalidCredentials');
  }
  return msg || t('auth.errAuthGeneric');
}

export default function Login() {
  const { t } = useTranslation();
  const location = useLocation();
  const [theme, setTheme] = useState(getInitialTheme);
  const [mode, setMode] = useState('login'); // 'login' | 'signup' | 'recovery'
  const [nome, setNome] = useState('');
  const [crefito, setCrefito] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState(() => location.state?.successMsg || '');
  const [locked, setLocked] = useState(true);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const authCardRef = useRef(null);
  const nomeInputRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (location.state?.successMsg) {
      setSuccessMsg(location.state.successMsg);
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const unlock = () => {
    if (!locked) return;
    setLocked(false);
    setEmail('');
    setPassword('');
  };

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setSuccessMsg('');
  };

  const handleStartTrialCta = () => {
    switchMode('signup');
    setLocked(false);
    authCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      nomeInputRef.current?.focus();
    }, 220);
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!email.trim()) {
      setError(t('auth.errInvalidEmail'));
      return;
    }

    if (mode === 'recovery') {
      setLoading(true);
      try {
        if (isSupabaseConfigured()) {
          const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
            redirectTo: `${window.location.origin}/reset-password`,
          });
          if (resetErr) throw resetErr;
        }
        setSuccessMsg(t('auth.msgRecoverySent'));
      } catch (err) {
        setError(err.message || t('auth.errRecoveryGeneric'));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (password.length < 6) {
      setError(t('auth.errPasswordLength'));
      return;
    }

    if (mode === 'signup' && !nome.trim()) {
      setError(t('auth.errFullNameRequired'));
      return;
    }

    if (mode === 'signup' && !acceptedTerms) {
      setError(t('auth.errConsentRequired'));
      return;
    }

    const consentTimestamp = mode === 'signup' ? new Date().toISOString() : undefined;

    setLoading(true);
    try {
      if (isSupabaseConfigured()) {
        if (mode === 'signup') {
          const { data, error: signUpErr } = await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: {
              data: {
                nome: nome.trim(),
                crefito: crefito.trim(),
                prof: 'fisio',
                lgpd_consent_at: consentTimestamp,
                terms_version: SITE_COMPANY.termsVersion,
              },
            },
          });
          if (signUpErr) throw signUpErr;
          trackSignUp('email');
          trackActivationEvent('trial_started', { email: email.trim(), plan: 'trial' });
          initTrialSubscriptionIfMissing();
          persistLocalSession({
            id: data.user?.id,
            nome: nome.trim(),
            email: email.trim(),
            crefito: crefito.trim(),
            lgpdConsentAt: consentTimestamp,
          });
          if (!data.session) {
            setSuccessMsg(t('auth.msgAccountCreated'));
            setLoading(false);
            return;
          }
        } else {
          const { data, error: signInErr } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });
          if (signInErr) throw signInErr;
          const metaNome = data.user?.user_metadata?.nome || '';
          const metaCrefito = data.user?.user_metadata?.crefito || '';
          const dbProfile = (!metaNome || !metaCrefito) && data.user?.id
            ? await getProfile(data.user.id).catch(() => null)
            : null;
          persistLocalSession({
            id: data.user?.id,
            nome: metaNome || dbProfile?.nome || email.split('@')[0],
            email: data.user?.email || dbProfile?.email || email.trim(),
            crefito: metaCrefito || dbProfile?.crefito || '',
          });
        }
      } else {
        if (mode === 'signup') {
          trackSignUp('email');
          initTrialSubscriptionIfMissing();
        }
        persistLocalSession({
          nome: nome.trim() || email.split('@')[0],
          email: email.trim(),
          crefito: crefito.trim(),
          lgpdConsentAt: consentTimestamp,
        });
      }
      navigate('/dashboard');
    } catch (err) {
      setError(translateAuthError(err, t));
    } finally {
      setLoading(false);
    }
  };

  const titleByMode = {
    login: t('auth.titleLogin'),
    signup: t('auth.titleSignup'),
    recovery: t('auth.titleRecovery'),
  };

  const subtitleByMode = {
    login: t('auth.subtitleLogin'),
    signup: t('auth.subtitleSignup'),
    recovery: t('auth.subtitleRecovery'),
  };

  const scalesBlocks = [
    {
      Icon: Bone,
      accentBg: 'var(--spec-ortho-bg)',
      accentFg: 'var(--spec-ortho-fg)',
      title: t('auth.scalesGroups.orthoTitle'),
      items: t('auth.scalesGroups.orthoItems'),
    },
    {
      Icon: Brain,
      accentBg: 'var(--spec-neuro-bg)',
      accentFg: 'var(--spec-neuro-fg)',
      title: t('auth.scalesGroups.neuroTitle'),
      items: t('auth.scalesGroups.neuroItems'),
    },
    {
      Icon: HeartPulse,
      accentBg: 'var(--spec-cardio-bg)',
      accentFg: 'var(--spec-cardio-fg)',
      title: t('auth.scalesGroups.cardioTitle'),
      items: t('auth.scalesGroups.cardioItems'),
    },
    {
      Icon: Layers,
      accentBg: 'var(--amberBg)',
      accentFg: 'var(--amber)',
      title: t('auth.scalesGroups.cifTitle'),
      items: t('auth.scalesGroups.cifItems'),
    },
  ];

  return (
    <div className="login-page-container">
      <div className="bg-effects">
        <div className="primary-glow glow-1" />
        <div className="primary-glow glow-2" />
      </div>

      {/* Top Utility Bar */}
      <header className="login-topbar">
        <SasyraLogo size="md" />
        <div className="login-top-controls">
          <button
            type="button"
            className="login-topbar-btn"
            onClick={() => setSupportOpen(true)}
          >
            <Headphones size={14} strokeWidth={1.85} />
            <span>{t('auth.supportBtn')}</span>
          </button>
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

      <main className="login-landing-main">
        {/* 2-Column Above-the-Fold Grid (7 cols left / 5 cols right) */}
        <div className="login-split-shell">
          <section className="login-hero-column" aria-label={t('brand.tagline')}>
            <div className="hero-gold-badge">
              <Award size={14} strokeWidth={2} />
              <span>{t('auth.heroBadge')}</span>
            </div>

            <h1 className="login-hero-headline">{t('auth.heroHeadline')}</h1>
            <p className="login-hero-lead">{t('auth.heroLead')}</p>

            <div className="login-hero-cta-row">
              <button
                type="button"
                className="hero-primary-cta"
                onClick={handleStartTrialCta}
              >
                <Sparkles size={16} strokeWidth={2} />
                <span>{t('auth.heroCta')}</span>
                <ArrowRight size={16} strokeWidth={2} />
              </button>
              <span className="hero-cta-microcopy">{t('auth.heroCtaMicrocopy')}</span>
            </div>

            {/* Diferenciais em números (primeira dobra) */}
            <div className="login-hero-numbers" aria-label="Diferenciais">
              {[
                { n: '81', l: t('auth.differentialNumbers.testsLabel') },
                { n: '42', l: t('auth.differentialNumbers.videoLabel') },
                { n: '116', l: t('auth.differentialNumbers.scalesLabel') },
                { n: '3', l: t('auth.differentialNumbers.specialtiesLabel') },
              ].map(({ n, l }) => (
                <div key={l} className="login-hero-number">
                  <strong>{n}</strong>
                  <span>{l}</span>
                </div>
              ))}
            </div>

            {/* Single Highlight Card: 4 Scannable Digitalized Scales Groups */}
            <div className="login-scales-card" aria-label={t('auth.scalesCardHeader')}>
              <div className="login-scales-card-header">{t('auth.scalesCardHeader')}</div>
              <div className="login-scales-list">
                {scalesBlocks.map(({ Icon, accentBg, accentFg, title, items }) => (
                  <div key={title} className="login-scale-pill">
                    <span className="login-scale-icon" style={{ background: accentBg, color: accentFg }}>
                      <Icon size={15} strokeWidth={1.85} />
                    </span>
                    <span className="login-scale-text">
                      <strong>{title}:</strong> {items}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <p className="login-trust-line">
              <ShieldCheck size={15} strokeWidth={1.9} style={{ color: 'var(--emerald)', flexShrink: 0 }} />
              <span>{t('auth.trustLine')}</span>
            </p>
          </section>

          {/* Right Column: Unified Auth & Trial Conversion Card */}
          <div className="login-auth-column" ref={authCardRef}>
            <section className="glass-panel">
              {mode !== 'recovery' && (
                <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'login'}
                    className={`auth-tab-btn ${mode === 'login' ? 'is-active' : ''}`}
                    onClick={() => switchMode('login')}
                  >
                    {t('auth.tabLogin')}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'signup'}
                    className={`auth-tab-btn ${mode === 'signup' ? 'is-active' : ''}`}
                    onClick={() => switchMode('signup')}
                  >
                    <Sparkles size={14} strokeWidth={1.75} /> {t('auth.tabSignup')}
                  </button>
                </div>
              )}

              <div className="welcome-section">
                <h2 className="welcome-title">{titleByMode[mode]}</h2>
                <p className="welcome-subtitle">{subtitleByMode[mode]}</p>
              </div>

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

              <form className="login-form" onSubmit={handleLogin} autoComplete="off">
                {mode === 'signup' && (
                  <>
                    <div className="input-container">
                      <label className="input-label" htmlFor="nome">{t('auth.fieldFullName')}</label>
                      <div className="input-glass">
                        <User size={16} strokeWidth={1.75} className="input-icon" />
                        <input
                          ref={nomeInputRef}
                          className="input-field"
                          id="nome"
                          name="nome"
                          type="text"
                          placeholder={t('auth.fieldFullNamePlaceholder')}
                          required
                          value={nome}
                          onChange={(e) => setNome(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="input-container">
                      <label className="input-label" htmlFor="crefito">{t('auth.fieldCrefito')}</label>
                      <div className="input-glass">
                        <BadgeCheck size={16} strokeWidth={1.75} className="input-icon" />
                        <input
                          className="input-field"
                          id="crefito"
                          name="crefito"
                          type="text"
                          placeholder={t('auth.crefitoPlaceholder')}
                          value={crefito}
                          onChange={(e) => setCrefito(e.target.value)}
                        />
                      </div>
                    </div>
                  </>
                )}

                <div className="input-container">
                  <label className="input-label" htmlFor="email">{t('auth.fieldEmail')}</label>
                  <div className="input-glass">
                    <Mail size={16} strokeWidth={1.75} className="input-icon" />
                    <input
                      className="input-field"
                      id="email"
                      name="email"
                      type="email"
                      placeholder={t('auth.fieldEmailPlaceholder')}
                      required
                      autoComplete="off"
                      readOnly={locked}
                      onFocus={unlock}
                      onClick={unlock}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </div>

                {mode !== 'recovery' && (
                  <div className="input-container">
                    <div className="label-row">
                      <label className="input-label" htmlFor="password">{t('auth.fieldPassword')}</label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          className="text-link-btn"
                          onClick={() => switchMode('recovery')}
                        >
                          {t('auth.forgotPassword')}
                        </button>
                      )}
                    </div>
                    <div className="input-glass">
                      <Lock size={16} strokeWidth={1.75} className="input-icon" />
                      <input
                        className="input-field"
                        id="password"
                        name="password"
                        type="password"
                        placeholder="••••••••"
                        required
                        autoComplete="off"
                        readOnly={locked}
                        onFocus={unlock}
                        onClick={unlock}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                {mode === 'signup' && (
                  <label className="login-consent-box" htmlFor="signup-lgpd-consent">
                    <input
                      id="signup-lgpd-consent"
                      type="checkbox"
                      checked={acceptedTerms}
                      onChange={(e) => setAcceptedTerms(e.target.checked)}
                    />
                    <span>
                      {t('auth.consentCheckboxPrefix')}{' '}
                      <Link to="/termos" className="text-link-btn">{t('auth.legalTerms')}</Link>,{' '}
                      <Link to="/privacidade" className="text-link-btn">{t('auth.legalPrivacy')}</Link>{' '}
                      {t('auth.legalAnd')}{' '}
                      <Link to="/consentimento" className="text-link-btn">{t('auth.legalConsent')}</Link>.
                    </span>
                  </label>
                )}

                <button className="submit-btn" type="submit" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 size={16} strokeWidth={1.75} className="animate-spin" />{' '}
                      {mode === 'signup'
                        ? t('auth.loadingSignup')
                        : mode === 'recovery'
                          ? t('auth.loadingRecovery')
                          : t('auth.loadingLogin')}
                    </>
                  ) : (
                    <>
                      {mode === 'signup'
                        ? t('auth.submitSignup')
                        : mode === 'recovery'
                          ? t('auth.submitRecovery')
                          : t('auth.submitLogin')}
                      <ArrowRight size={16} strokeWidth={1.75} />
                    </>
                  )}
                </button>
              </form>

              {mode === 'login' && (
                <p className="login-legal-consent">
                  {t('auth.legalPrefix')}{' '}
                  <Link to="/termos" className="text-link-btn">{t('auth.legalTerms')}</Link>,{' '}
                  <Link to="/privacidade" className="text-link-btn">{t('auth.legalPrivacy')}</Link>{' '}
                  {t('auth.legalAnd')}{' '}
                  <Link to="/consentimento" className="text-link-btn">{t('auth.legalConsent')}</Link>.
                </p>
              )}

              {mode === 'recovery' && (
                <div className="auth-recovery-footer">
                  <button
                    type="button"
                    className="text-link-btn"
                    onClick={() => switchMode('login')}
                  >
                    <ArrowLeft size={14} strokeWidth={1.75} /> {t('auth.backToLogin')}
                  </button>
                </div>
              )}
            </section>

            <footer className="login-footer">
              <div className="footer-badge">
                <ShieldCheck size={14} strokeWidth={1.75} style={{ color: 'var(--emerald)' }} />
                <span className="footer-text">{t('auth.footerSecurity')}</span>
              </div>
            </footer>
          </div>
        </div>

        {/* Carrossel de telas reais do sistema (pronto para vídeo vertical) */}
        <section className="landing-section login-demo-video-section" aria-label="Demonstração do sistema">
          <div className="landing-section-header">
            <h2 className="landing-section-title">{t('auth.demoSectionTitle')}</h2>
            <p className="landing-section-subtitle">{t('auth.demoSectionSubtitle')}</p>
          </div>
          <LandingCarousel />
        </section>

        {/* Preços dos planos */}
        <section className="landing-section" aria-labelledby="pricing-heading">
          <div className="landing-section-header">
            <h2 id="pricing-heading" className="landing-section-title">{t('auth.pricingSectionTitle')}</h2>
            <p className="landing-section-subtitle">{t('auth.pricingSectionSubtitle')}</p>
          </div>
          <div className="login-pricing-grid">
            {[
              { name: t('auth.plans.essencialName'), price: '69,90', period: t('auth.plans.perMonth'), desc: t('auth.plans.essencialDesc'), highlight: false },
              { name: t('auth.plans.comboName'), price: '119,90', period: t('auth.plans.perMonth'), desc: t('auth.plans.comboDesc'), highlight: false },
              { name: t('auth.plans.allAccessName'), price: '149,90', period: t('auth.plans.perMonth'), desc: t('auth.plans.allAccessDesc'), highlight: true },
            ].map((p) => (
              <div key={p.name} className={`login-price-card ${p.highlight ? 'is-highlight' : ''}`}>
                <div className="login-price-name">{p.name}</div>
                <div className="login-price-amount"><span className="login-price-currency">R$</span>{p.price}<span className="login-price-period">{p.period}</span></div>
                <div className="login-price-desc">{p.desc}</div>
              </div>
            ))}
          </div>
          <div className="benchmark-footnote">{t('auth.heroCtaMicrocopy')}</div>
        </section>

        {/* Section 2: Timed Workflow Comparison (Traditional vs. SASYRA) */}
        <section className="landing-section" aria-labelledby="benchmark-heading">
          <div className="landing-section-header">
            <h2 id="benchmark-heading" className="landing-section-title">
              {t('auth.benchmarkSectionTitle')}
            </h2>
            <p className="landing-section-subtitle">
              {t('auth.benchmarkSectionSubtitle')}
            </p>
          </div>

          <div className="benchmark-grid">
            <div className="benchmark-card benchmark-card-traditional">
              <div className="benchmark-card-head">
                <div className="benchmark-card-title-row">
                  <Clock size={17} strokeWidth={2} />
                  <h3>{t('auth.benchmarkTraditionalTitle')}</h3>
                </div>
                <span className="benchmark-badge benchmark-badge-muted">
                  {t('auth.benchmarkTraditionalBadge')}
                </span>
              </div>
              <ul className="benchmark-list">
                {['step1', 'step2', 'step3', 'step4'].map((stepKey) => (
                  <li key={stepKey} className="benchmark-list-item">
                    <span>{t(`auth.benchmarkTraditionalItems.${stepKey}Label`)}</span>
                    <strong>{t(`auth.benchmarkTraditionalItems.${stepKey}Time`)}</strong>
                  </li>
                ))}
              </ul>
            </div>

            <div className="benchmark-card benchmark-card-sasyra">
              <div className="benchmark-card-head">
                <div className="benchmark-card-title-row">
                  <Sparkles size={17} strokeWidth={2} />
                  <h3>{t('auth.benchmarkSasyraTitle')}</h3>
                </div>
                <span className="benchmark-badge benchmark-badge-emerald">
                  {t('auth.benchmarkSasyraBadge')}
                </span>
              </div>
              <ul className="benchmark-list">
                {['step1', 'step2', 'step3', 'step4'].map((stepKey) => (
                  <li key={stepKey} className="benchmark-list-item">
                    <span>{t(`auth.benchmarkSasyraItems.${stepKey}Label`)}</span>
                    <strong>{t(`auth.benchmarkSasyraItems.${stepKey}Time`)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <p className="benchmark-footnote">{t('auth.benchmarkFootnote')}</p>
        </section>

        {/* Section 3: Clinical Authority & Physician Referrals */}
        <section className="landing-section" aria-labelledby="authority-heading">
          <div className="landing-section-header">
            <h2 id="authority-heading" className="landing-section-title">
              {t('auth.authoritySectionTitle')}
            </h2>
            <p className="landing-section-subtitle">
              {t('auth.authoritySectionSubtitle')}
            </p>
          </div>

          <div className="authority-grid">
            {[
              {
                key: 'firstSession',
                Icon: FileCheck2,
                title: t('auth.authorityCards.firstSessionTitle'),
                desc: t('auth.authorityCards.firstSessionDesc'),
              },
              {
                key: 'physician',
                Icon: TrendingUp,
                title: t('auth.authorityCards.physicianTitle'),
                desc: t('auth.authorityCards.physicianDesc'),
              },
              {
                key: 'library',
                Icon: Video,
                title: t('auth.authorityCards.libraryTitle'),
                desc: t('auth.authorityCards.libraryDesc'),
              },
            ].map(({ key, Icon, title, desc }) => (
              <article key={key} className="authority-card">
                <span className="authority-icon-wrap">
                  <Icon size={18} strokeWidth={1.9} />
                </span>
                <h3 className="authority-card-title">{title}</h3>
                <p className="authority-card-desc">{desc}</p>
              </article>
            ))}
          </div>

          <div className="authority-bottom-cta">
            <button
              type="button"
              className="hero-primary-cta"
              onClick={handleStartTrialCta}
            >
              <Sparkles size={16} strokeWidth={2} />
              <span>{t('auth.heroCta')}</span>
              <ArrowRight size={16} strokeWidth={2} />
            </button>
            <span className="hero-cta-microcopy">{t('auth.heroCtaMicrocopy')}</span>
          </div>
        </section>

        {/* Footer Legal, Corporativo (CDC/CNPJ) e Suporte */}
        <footer className="login-site-footer" aria-label="Informações legais e contato">
          <div className="login-site-footer-top">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <strong style={{ color: 'var(--text)', fontSize: 13 }}>
                {SITE_COMPANY.legalName}
              </strong>
              <span>CNPJ {SITE_COMPANY.cnpj}</span>
            </div>

            <nav className="login-site-footer-links" aria-label="Links institucionais">
              <Link to="/termos">{t('auth.legalTerms')}</Link>
              <Link to="/privacidade">{t('auth.legalPrivacy')}</Link>
              <Link to="/consentimento">{t('auth.legalConsent')}</Link>
              <Link to="/plans">{t('auth.plansLink')}</Link>
              <button type="button" onClick={() => setSupportOpen(true)}>
                <Headphones size={13} strokeWidth={1.85} /> {t('auth.supportBtn')}
              </button>
              <a href={SITE_MAILTO.contact}>{SITE_EMAILS.contact}</a>
              <InstagramLink variant="text" />
            </nav>
          </div>

          <div className="login-site-footer-meta">
            <span>{t('auth.footerAiDisclaimer')}</span>
            <span>
              {t('auth.footerPortabilityNote')} · DPO / LGPD:{' '}
              <a href={SITE_MAILTO.privacy} style={{ color: 'var(--primary)', textDecoration: 'none', fontWeight: 600 }}>
                {SITE_EMAILS.privacy}
              </a>
            </span>
          </div>
        </footer>
      </main>

      <SupportModal isOpen={supportOpen} onClose={() => setSupportOpen(false)} />
    </div>
  );
}
