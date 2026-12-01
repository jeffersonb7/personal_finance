import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';

export const AuthScreen: React.FC = () => {
  const { login, register } = useFinance();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register(email.trim(), name.trim(), password);
      }
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao autenticar');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F8F6] text-[#18181B] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        {/* Brand */}
        <div className="text-center space-y-2">
          <div className="inline-flex h-10 w-10 rounded-xl bg-[#1F2937] items-center justify-center mx-auto">
            <span className="h-3.5 w-3.5 rounded-xs bg-[#F8F8F6] rotate-45 block" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-[#18181B]">FinVista</h1>
          <p className="text-xs text-[#63636B]">
            Controle financeiro pessoal e projeções
          </p>
        </div>

        {/* Auth Card */}
        <div className="rounded-2xl bg-white border border-[#EAEAE6] p-6 shadow-xs space-y-5">
          <div className="flex rounded-lg bg-[#F2F2EE] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === 'login' ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#63636B]'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === 'register' ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#63636B]'
              }`}
            >
              Criar conta
            </button>
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-lg bg-[#FDF2F1] border border-[#EBC7C4] text-xs text-[#B4433B]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <div>
                <label className="block text-xs text-[#63636B] mb-1">Nome</label>
                <input
                  required
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Seu nome"
                  className="w-full rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] focus:border-[#2B5F8A] focus:bg-white px-3.5 py-2.5 text-sm text-[#18181B] outline-none transition-colors"
                />
              </div>
            )}

            <div>
              <label className="block text-xs text-[#63636B] mb-1">E-mail</label>
              <input
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@exemplo.com"
                className="w-full rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] focus:border-[#2B5F8A] focus:bg-white px-3.5 py-2.5 text-sm text-[#18181B] outline-none transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs text-[#63636B] mb-1">
                Senha {mode === 'register' && '(mín. 8 caracteres)'}
              </label>
              <input
                required
                type="password"
                minLength={8}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] focus:border-[#2B5F8A] focus:bg-white px-3.5 py-2.5 text-sm text-[#18181B] outline-none transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg bg-[#1F2937] hover:bg-[#111827] disabled:opacity-50 text-white text-xs font-medium transition-colors cursor-pointer mt-1"
            >
              {submitting
                ? 'Autenticando...'
                : mode === 'login'
                  ? 'Entrar na minha conta'
                  : 'Criar conta segura'}
            </button>
          </form>
        </div>

        <p className="text-[11px] text-[#94949C] text-center inline-flex items-center justify-center gap-1.5 w-full">
          <Lock className="h-3 w-3" />
          Sessão protegida por cookie HttpOnly e criptografia AES-256-GCM
        </p>
      </div>
    </div>
  );
};
