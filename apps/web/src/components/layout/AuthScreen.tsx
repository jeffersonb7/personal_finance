import React, { useState } from 'react';
import { AlertCircle, ArrowRight, Lock } from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';
import { ApiError } from '../../services/api';

export const AuthScreen: React.FC = () => {
  const { login, register } = useFinance();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearErrors();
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

  const inputClass = (hasErr: boolean) =>
    `w-full rounded-lg border px-3.5 py-2.5 text-sm text-ink-primary outline-none transition-colors ${
      hasErr
        ? 'bg-negative-bg/50 border-negative focus:border-negative'
        : 'bg-canvas border-hairline focus:border-projection focus:bg-surface'
    }`;

  return (
    <div className="min-h-screen bg-canvas text-ink-primary flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        {/* Brand */}
        <div className="text-center space-y-2">
          <div className="inline-flex h-10 w-10 rounded-xl bg-action-primary items-center justify-center mx-auto">
            <span className="h-3.5 w-3.5 rounded-xs bg-canvas rotate-45 block" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-ink-primary">FinVista</h1>
          <p className="text-xs text-ink-secondary">Controle financeiro pessoal e projeções</p>
        </div>

        {/* Auth Card */}
        <div className="rounded-2xl bg-surface border border-hairline p-6 shadow-xs space-y-5">
          <div className="flex rounded-lg bg-surface-subtle p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                clearErrors();
              }}
              className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === 'login' ? 'bg-surface text-ink-primary shadow-xs' : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                clearErrors();
              }}
              className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === 'register' ? 'bg-surface text-ink-primary shadow-xs' : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Criar conta
            </button>
          </div>

          {/* Contextual Error Banner (only when no field-specific errors, or when email already exists with quick action) */}
          {emailTaken ? (
            <div className="p-3.5 rounded-xl bg-warning-bg border border-warning-border space-y-2">
              <div className="flex items-start gap-2 text-xs text-warning">
                <AlertCircle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
                <span>
                  Este e-mail já possui uma conta cadastrada. Você pode entrar diretamente com ele.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  clearErrors();
                }}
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

          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            {mode === 'register' && (
              <div>
                <label className="block text-xs text-ink-secondary mb-1">Nome</label>
                <input
                  required
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearErrors('name');
                  }}
                  placeholder="Seu nome"
                  className={inputClass(Boolean(fieldErrors.name))}
                />
                {fieldErrors.name && (
                  <p className="text-[11px] text-negative mt-1">Nome {fieldErrors.name[0]}.</p>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs text-ink-secondary mb-1">E-mail</label>
              <input
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearErrors('email');
                }}
                placeholder="voce@exemplo.com"
                className={inputClass(Boolean(fieldErrors.email))}
              />
              {fieldErrors.email && !emailTaken && (
                <p className="text-[11px] text-negative mt-1">E-mail {fieldErrors.email[0]}.</p>
              )}
            </div>

            <div>
              <label className="block text-xs text-ink-secondary mb-1">
                Senha {mode === 'register' && '(mín. 8 caracteres)'}
              </label>
              <input
                required
                type="password"
                minLength={8}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearErrors('password');
                }}
                placeholder="••••••••"
                className={inputClass(Boolean(fieldErrors.password))}
              />
              {fieldErrors.password && (
                <p className="text-[11px] text-negative mt-1">
                  Senha {fieldErrors.password[0]}.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg bg-action-primary hover:bg-action-primary-hover disabled:opacity-50 text-white text-xs font-medium transition-colors cursor-pointer mt-1"
            >
              {submitting
                ? 'Autenticando...'
                : mode === 'login'
                  ? 'Entrar na minha conta'
                  : 'Criar conta segura'}
            </button>
          </form>
        </div>

        <p className="text-[11px] text-ink-muted text-center inline-flex items-center justify-center gap-1.5 w-full">
          <Lock className="h-3 w-3" />
          Sessão protegida por cookie HttpOnly e criptografia AES-256-GCM
        </p>
      </div>
    </div>
  );
};
