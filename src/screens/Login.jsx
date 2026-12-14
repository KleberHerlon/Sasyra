import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import LogoSVG from '../components/LogoSVG';
import { supabase } from '../lib/supabase';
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

function persistLocalSession({ nome, email, crefito, id }) {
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

export default function Login() {
  const [mode, setMode] = useState('login'); // 'login' | 'signup' | 'recovery'
  const [nome, setNome] = useState('');
  const [crefito, setCrefito] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [locked, setLocked] = useState(true);
  const navigate = useNavigate();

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

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!email.trim()) {
      setError('Informe um e-mail profissional válido.');
      return;
    }

    if (mode === 'recovery') {
      setLoading(true);
      try {
        if (isSupabaseConfigured()) {
          const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
            redirectTo: window.location.origin,
          });
          if (resetErr) throw resetErr;
        }
        setSuccessMsg(
          'Se este e-mail estiver cadastrado, enviaremos as instruções de redefinição de senha em instantes.'
        );
      } catch (err) {
        setError(err.message || 'Não foi possível enviar o e-mail de recuperação.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (password.length < 6) {
      setError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }

    if (mode === 'signup' && !nome.trim()) {
      setError('Informe seu nome completo para criar sua conta no Trial Gratuito.');
      return;
    }

    setLoading(true);
    try {
      if (isSupabaseConfigured()) {
        if (mode === 'signup') {
          const { data, error: signUpErr } = await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: {
              data: { nome: nome.trim(), crefito: crefito.trim(), prof: 'fisio' },
            },
          });
          if (signUpErr) throw signUpErr;
          initTrialSubscriptionIfMissing();
          persistLocalSession({
            id: data.user?.id,
            nome: nome.trim(),
            email: email.trim(),
            crefito: crefito.trim(),
          });
          if (!data.session) {
            setSuccessMsg('Conta criada! Verifique seu e-mail para confirmar o cadastro e acessar.');
            setLoading(false);
            return;
          }
        } else {
          const { data, error: signInErr } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });
          if (signInErr) throw signInErr;
          persistLocalSession({
            id: data.user?.id,
            nome: data.user?.user_metadata?.nome || email.split('@')[0],
            email: data.user?.email || email.trim(),
            crefito: data.user?.user_metadata?.crefito || '',
          });
        }
      } else {
        if (mode === 'signup') {
          initTrialSubscriptionIfMissing();
        }
        persistLocalSession({
          nome: nome.trim() || email.split('@')[0],
          email: email.trim(),
          crefito: crefito.trim(),
        });
      }
      navigate('/dashboard');
    } catch (err) {
      setError(err.message || 'Falha na autenticação. Verifique suas credenciais.');
    } finally {
      setLoading(false);
    }
  };

  const titleByMode = {
    login: 'Acesse sua clínica digital',
    signup: 'Comece seu Trial Gratuito',
    recovery: 'Recuperar acesso',
  };

  const subtitleByMode = {
    login: 'Prontuário clínico baseado em evidências para Fisioterapia.',
    signup: '7 dias ou 5 avaliações completas com IA — sem cartão de crédito.',
    recovery: 'Informe seu e-mail para receber o link de redefinição de senha.',
  };

  return (
    <div className="login-page-container">
      {/* Atmospheric Background Elements */}
      <div className="bg-effects">
        <div className="primary-glow glow-1"></div>
        <div className="primary-glow glow-2"></div>
      </div>

      {/* Login Container */}
      <main className="login-main">
        {/* Header / Logo */}
        <div className="login-header animate-float">
          <LogoSVG />
          <div className="launch-pills" aria-label="Especialidades ativas">
            <span className="launch-pill">🦴 Ortopedia</span>
            <span className="launch-pill">🧠 Neurofuncional</span>
            <span className="launch-pill">❤️ Cardiorrespiratória</span>
          </div>
        </div>

        {/* Glassmorphism Card */}
        <section className="glass-panel">
          <div className="welcome-section">
            <h2 className="welcome-title">{titleByMode[mode]}</h2>
            <p className="welcome-subtitle">{subtitleByMode[mode]}</p>
          </div>

          {error && (
            <div className="auth-alert auth-alert-error" role="alert">
              <span className="material-symbols-outlined">error</span>
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="auth-alert auth-alert-success" role="status">
              <span className="material-symbols-outlined">check_circle</span>
              <span>{successMsg}</span>
            </div>
          )}

          <form className="login-form" onSubmit={handleLogin} autoComplete="off">
            {mode === 'signup' && (
              <>
                <div className="input-container">
                  <label className="input-label" htmlFor="nome">NOME COMPLETO</label>
                  <div className="input-glass">
                    <span className="material-symbols-outlined input-icon">person</span>
                    <input
                      className="input-field"
                      id="nome"
                      name="nome"
                      type="text"
                      placeholder="Dr(a). Nome Sobrenome"
                      required
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                    />
                  </div>
                </div>

                <div className="input-container">
                  <label className="input-label" htmlFor="crefito">CREFITO (OPCIONAL)</label>
                  <div className="input-glass">
                    <span className="material-symbols-outlined input-icon">badge</span>
                    <input
                      className="input-field"
                      id="crefito"
                      name="crefito"
                      type="text"
                      placeholder="Ex: CREFITO-3/123456-F"
                      value={crefito}
                      onChange={(e) => setCrefito(e.target.value)}
                    />
                  </div>
                </div>
              </>
            )}

            {/* Email Field */}
            <div className="input-container">
              <label className="input-label" htmlFor="email">E-MAIL</label>
              <div className="input-glass">
                <span className="material-symbols-outlined input-icon">mail</span>
                <input
                  className="input-field"
                  id="email"
                  name="email"
                  type="email"
                  placeholder="nome@clinica.com"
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

            {/* Password Field */}
            {mode !== 'recovery' && (
              <div className="input-container">
                <div className="label-row">
                  <label className="input-label" htmlFor="password">SENHA</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      className="text-link-btn"
                      onClick={() => switchMode('recovery')}
                    >
                      Esqueci minha senha
                    </button>
                  )}
                </div>
                <div className="input-glass">
                  <span className="material-symbols-outlined input-icon">lock</span>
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

            {/* Action Button */}
            <button className="submit-btn" type="submit" disabled={loading}>
              {loading ? (
                <>
                  <span className="material-symbols-outlined animate-spin">progress_activity</span>
                  {mode === 'signup' ? 'Criando Trial...' : mode === 'recovery' ? 'Enviando...' : 'Autenticando...'}
                </>
              ) : (
                <>
                  {mode === 'signup'
                    ? 'Criar Conta Trial Grátis'
                    : mode === 'recovery'
                      ? 'Enviar link de recuperação'
                      : 'Entrar no Prontuário'}
                  <span className="material-symbols-outlined">arrow_forward</span>
                </>
              )}
            </button>
          </form>

          {/* SaaS Trial / Mode Switcher */}
          <div className="auth-switcher">
            {mode === 'login' ? (
              <>
                <span className="switcher-label">Ainda não usa o Sasyra?</span>
                <button
                  type="button"
                  className="trial-cta-btn"
                  onClick={() => switchMode('signup')}
                >
                  🎁 Começar Trial Gratuito (7 dias ou 5 avaliações)
                </button>
              </>
            ) : (
              <button
                type="button"
                className="text-link-btn"
                onClick={() => switchMode('login')}
              >
                ← Voltar para o login
              </button>
            )}
          </div>
        </section>

        {/* Footer Visual Hint */}
        <footer className="login-footer">
          <div className="footer-badge">
            <span className="pulse-dot"></span>
            <span className="footer-text">LGPD &amp; PRONTUÁRIO CRIPTOGRAFADO</span>
          </div>
        </footer>
      </main>

      {/* Visual Identity Background Images */}
      <div className="bg-image"></div>
    </div>
  );
}
