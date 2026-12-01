import React, { useState } from 'react';
import { X } from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ open, onClose }) => {
  const { login, register } = useFinance();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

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
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao autenticar');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-[#18181B]/30 backdrop-blur-xs" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md rounded-2xl bg-white border border-[#EAEAE6] shadow-xl shadow-black/8 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#EFEFEA]">
          <div>
            <h2 className="text-sm font-semibold text-[#18181B]">
              {mode === 'login' ? 'Conectar à API Elixir' : 'Criar conta FinVista'}
            </h2>
            <p className="text-[11px] text-[#94949C] mt-0.5">
              Sincronize seus dados no PostgreSQL com segurança
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#63636B] hover:text-[#18181B] hover:bg-[#F2F2EE] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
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

          {mode === 'register' && (
            <div>
              <label className="block text-xs text-[#63636B] mb-1">Nome</label>
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Seu nome"
                className="w-full rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] focus:border-[#2B5F8A] focus:bg-white px-3.5 py-2 text-sm text-[#18181B] outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs text-[#63636B] mb-1">E-mail</label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@exemplo.com"
              className="w-full rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] focus:border-[#2B5F8A] focus:bg-white px-3.5 py-2 text-sm text-[#18181B] outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-[#63636B] mb-1">Senha (mín. 8 caracteres)</label>
            <input
              required
              type="password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] focus:border-[#2B5F8A] focus:bg-white px-3.5 py-2 text-sm text-[#18181B] outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium text-[#63636B] hover:bg-[#F2F2EE] cursor-pointer"
            >
              Continuar offline
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#1F2937] hover:bg-[#111827] disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
            >
              {submitting ? 'Conectando...' : mode === 'login' ? 'Entrar' : 'Criar conta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
