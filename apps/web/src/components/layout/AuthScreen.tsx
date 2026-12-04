import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CreditCard,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';
import { ApiError } from '../../services/api';
import { BrandMark } from '../ui/BrandMark';

type AuthMode = 'login' | 'register';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const AuthScreen: React.FC = () => {
  const { login, register } = useFinance();
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const clearErrors = (field?: string) => {
    setFormError(null);
    if (field) {
      setFieldErrors((prev) => {
        if (!prev[field]) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    } else {
      setFieldErrors({});
    }
  };

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    clearErrors();
  };

  const validateClient = (): Record<string, string[]> => {
    const errors: Record<string, string[]> = {};
    const trimmedEmail = email.trim();
    const trimmedName = name.trim();

    if (mode === 'register' && trimmedName.length < 2) {
      errors.name = ['deve ter pelo menos 2 caracteres'];
    }

    if (!trimmedEmail) {
      errors.email = ['é obrigatório'];
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = ['não parece válido'];
    }

    if (!password) {
      errors.password = ['é obrigatória'];
    } else if (mode === 'register' && password.length < 8) {
      errors.password = ['deve ter no mínimo 8 caracteres'];
    }

    return errors;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearErrors();

    const clientErrors = validateClient();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register(email.trim(), name.trim(), password);
      }
      setPassword('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (Object.keys(err.fieldErrors).length > 0) {
          setFieldErrors(err.fieldErrors);
        }
        setFormError(err.message);
      } else {
        setFormError('Não foi possível autenticar. Tente novamente.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const emailTaken =
    mode === 'register' &&
    (fieldErrors.email?.some((m) => m.includes('cadastrado') || m.includes('taken')) ?? false);

  const passwordMeetsLength = password.length >= 8;

  const inputClass = (hasErr: boolean) =>
    `w-full rounded-xl border px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-muted/80 outline-none transition-colors ${
      hasErr
        ? 'bg-negative-bg/50 border-negative focus:border-negative'
        : 'bg-canvas border-hairline hover:border-border-strong focus:border-projection focus:bg-surface'
    }`;

  return (
    <div className="min-h-screen bg-canvas text-ink-primary grid lg:grid-cols-12">
      {/* Left Editorial Panel — Calm Paper Showcase (Desktop) */}
      <aside className="hidden lg:flex lg:col-span-6 xl:col-span-7 bg-surface border-r border-hairline bg-paper-grid flex-col justify-between p-12 xl:p-16">
        <div className="flex items-center justify-between">
          <BrandMark size="md" showWordmark />
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-subtle border border-hairline text-[11px] font-medium text-ink-secondary">
            Controle Financeiro & Projeções
          </span>
        </div>

        <div className="max-w-lg space-y-8 my-auto py-8">
          <div className="space-y-3">
            <h1 className="text-3xl xl:text-[38px] font-semibold tracking-tight leading-[1.14] text-ink-primary">
              Clareza calma para cada decisão financeira.
            </h1>
            <p className="text-sm text-ink-secondary leading-relaxed max-w-md">
              Acompanhe patrimônio, faturas de cartão e projeções de fluxo de caixa em uma
              interface serena — pensada para leitura diária sem ruído visual.
            </p>
          </div>

          {/* Editorial Verdict Preview Card */}
          <div
            className="rounded-2xl bg-surface border border-hairline p-6 shadow-card space-y-5"
            aria-hidden="true"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  Patrimônio líquido
                </p>
                <p className="text-[28px] font-semibold tracking-tight tabular-nums leading-none text-ink-primary">
                  <span className="text-base font-medium text-ink-muted mr-1">R$</span>
                  84.320
                  <span className="text-lg font-medium text-ink-muted">,00</span>
                </p>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-positive-bg border border-positive-border text-[11px] font-semibold text-positive tabular-nums">
                +4,8% no mês
              </span>
            </div>

            {/* Calm Paper Projection Sparkline */}
            <div className="pt-1">
              <svg
                viewBox="0 0 360 72"
                fill="none"
                className="w-full h-16 overflow-visible"
                preserveAspectRatio="none"
              >
                <defs>
                  <linearGradient id="lianance-auth-spark" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2B5F8A" stopOpacity="0.14" />
                    <stop offset="100%" stopColor="#2B5F8A" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <line
                  x1="0"
                  y1="56"
                  x2="360"
                  y2="56"
                  stroke="#EAEAE6"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <path
                  d="M0 54 C48 50, 76 44, 124 41 C172 38, 210 29, 258 22 C300 16, 330 12, 360 8 L360 70 L0 70 Z"
                  fill="url(#lianance-auth-spark)"
                />
                <path
                  d="M0 54 C48 50, 76 44, 124 41 C172 38, 210 29, 258 22 C300 16, 330 12, 360 8"
                  stroke="#2B5F8A"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="360" cy="8" r="3.5" fill="#FFFFFF" stroke="#2B5F8A" strokeWidth="2" />
              </svg>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-4 border-t border-hairline">
              <div>
                <p className="text-[11px] text-ink-muted">Livre para gastar</p>
                <p className="text-sm font-semibold tabular-nums text-ink-primary mt-0.5">
                  <span className="text-ink-muted font-medium mr-0.5">R$</span>4.180
                  <span className="text-ink-muted font-medium">,00</span>
                </p>
              </div>
              <div className="border-l border-hairline pl-4">
                <p className="text-[11px] text-ink-muted">Projeção em 6 meses</p>
                <p className="text-sm font-semibold tabular-nums text-projection mt-0.5">
                  <span className="text-ink-muted font-medium mr-0.5">R$</span>96.450
                  <span className="text-ink-muted font-medium">,00</span>
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Calm Editorial Pillars */}
        <div className="grid grid-cols-3 gap-6 pt-6 border-t border-hairline">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-primary">
              <TrendingUp className="h-3.5 w-3.5 text-projection" />
              Projeções reais
            </div>
            <p className="text-[11px] text-ink-secondary leading-relaxed">
              Simule cenários de 12 meses com recorrências e metas.
            </p>
          </div>
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-primary">
              <CreditCard className="h-3.5 w-3.5 text-positive" />
              Faturas sob controle
            </div>
            <p className="text-[11px] text-ink-secondary leading-relaxed">
              Fechamento, parcelamentos e conciliação de cartões.
            </p>
          </div>
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-primary">
              <ShieldCheck className="h-3.5 w-3.5 text-ink-primary" />
              Privacidade total
            </div>
            <p className="text-[11px] text-ink-secondary leading-relaxed">
              Dados protegidos em repouso com AES-256-GCM.
            </p>
          </div>
        </div>
      </aside>

      {/* Right Auth Column */}
      <main className="col-span-12 lg:col-span-6 xl:col-span-5 flex flex-col justify-between p-6 sm:p-10 lg:p-12">
        {/* Mobile Brand Header */}
        <div className="flex lg:hidden items-center justify-center pt-2">
          <BrandMark size="md" showWordmark />
        </div>

        {/* Centered Form Area */}
        <div className="w-full max-w-[400px] mx-auto my-auto py-8 space-y-6">
          <div className="space-y-1.5 text-center lg:text-left">
            <h2 className="text-2xl font-semibold tracking-tight text-ink-primary">
              {mode === 'login' ? 'Bem-vindo de volta' : 'Crie sua conta'}
            </h2>
            <p className="text-xs sm:text-[13px] text-ink-secondary leading-relaxed">
              {mode === 'login'
                ? 'Entre para acompanhar seu patrimônio, contas e projeções.'
                : 'Organize seu fluxo financeiro com clareza em menos de um minuto.'}
            </p>
          </div>

          <div className="rounded-2xl bg-surface border border-hairline p-6 sm:p-7 shadow-card space-y-5">
            {/* Segmented Mode Toggle */}
            <div
              role="tablist"
              aria-label="Modo de autenticação"
              className="grid grid-cols-2 rounded-xl bg-surface-subtle p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`py-2 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  mode === 'login'
                    ? 'bg-surface text-ink-primary shadow-xs'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Entrar
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => switchMode('register')}
                className={`py-2 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  mode === 'register'
                    ? 'bg-surface text-ink-primary shadow-xs'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Criar conta
              </button>
            </div>

            {/* Contextual Error / Duplicate Email Banner */}
            {emailTaken ? (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-warning-bg border border-warning-border space-y-2"
              >
                <div className="flex items-start gap-2 text-xs text-warning">
                  <AlertCircle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
                  <span>
                    Este e-mail já possui uma conta cadastrada. Você pode entrar diretamente com ele.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-warning hover:opacity-80 cursor-pointer"
                >
                  Ir para Entrar <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              formError &&
              Object.keys(fieldErrors).length === 0 && (
                <div
                  role="alert"
                  className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-negative-bg border border-negative-border text-xs text-negative"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-medium text-ink-secondary mb-1.5"
                  >
                    Nome
                  </label>
                  <input
                    id="auth-name"
                    required
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      clearErrors('name');
                    }}
                    placeholder="Como prefere ser chamado"
                    aria-invalid={Boolean(fieldErrors.name)}
                    aria-describedby={fieldErrors.name ? 'auth-name-error' : undefined}
                    className={inputClass(Boolean(fieldErrors.name))}
                  />
                  {fieldErrors.name && (
                    <p id="auth-name-error" className="text-[11px] text-negative mt-1.5">
                      Nome {fieldErrors.name[0]}.
                    </p>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-ink-secondary mb-1.5"
                >
                  E-mail
                </label>
                <input
                  id="auth-email"
                  required
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearErrors('email');
                  }}
                  placeholder="voce@exemplo.com"
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email && !emailTaken ? 'auth-email-error' : undefined}
                  className={inputClass(Boolean(fieldErrors.email))}
                />
                {fieldErrors.email && !emailTaken && (
                  <p id="auth-email-error" className="text-[11px] text-negative mt-1.5">
                    E-mail {fieldErrors.email[0]}.
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Senha
                  </label>
                  {mode === 'register' && (
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] transition-colors ${
                        passwordMeetsLength ? 'text-positive font-medium' : 'text-ink-muted'
                      }`}
                    >
                      {passwordMeetsLength && <Check className="h-3 w-3" />}
                      Mín. 8 caracteres
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    required
                    type={showPassword ? 'text' : 'password'}
                    minLength={8}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      clearErrors('password');
                    }}
                    placeholder="••••••••"
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'auth-password-error' : undefined}
                    className={`${inputClass(Boolean(fieldErrors.password))} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-ink-muted hover:text-ink-primary transition-colors cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p id="auth-password-error" className="text-[11px] text-negative mt-1.5">
                    Senha {fieldErrors.password[0]}.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-action-primary hover:bg-action-primary-hover disabled:opacity-55 text-white text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-2 mt-1"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Autenticando...
                  </>
                ) : (
                  <>
                    {mode === 'login' ? 'Entrar na minha conta' : 'Criar conta segura'}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </form>
          </div>

          <p className="text-xs text-ink-secondary text-center">
            {mode === 'login' ? (
              <>
                Ainda não tem conta?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-semibold text-ink-primary underline decoration-hairline underline-offset-4 hover:decoration-ink-primary transition-colors cursor-pointer"
                >
                  Criar agora
                </button>
              </>
            ) : (
              <>
                Já possui uma conta?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-semibold text-ink-primary underline decoration-hairline underline-offset-4 hover:decoration-ink-primary transition-colors cursor-pointer"
                >
                  Entrar
                </button>
              </>
            )}
          </p>
        </div>

        {/* Security Footer */}
        <p className="text-[11px] text-ink-muted text-center inline-flex items-center justify-center gap-1.5 w-full">
          <Lock className="h-3 w-3 shrink-0" />
          Sessão protegida por cookie HttpOnly e criptografia AES-256-GCM
        </p>
      </main>
    </div>
  );
};
