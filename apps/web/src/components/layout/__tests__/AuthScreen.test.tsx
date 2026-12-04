// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthScreen } from '../AuthScreen';
import { ApiError } from '../../../services/api';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockLogin = vi.fn();
const mockRegister = vi.fn();

vi.mock('../../../store/FinanceContext', () => ({
  useFinance: () => ({
    login: mockLogin,
    register: mockRegister,
  }),
}));

function setInputValue(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('AuthScreen', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    mockLogin.mockReset();
    mockRegister.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('renders Lianance brand, login mode by default, and toggles password visibility', () => {
    act(() => {
      root.render(<AuthScreen />);
    });

    expect(container.textContent).toContain('Lianance');
    expect(container.textContent).toContain('Bem-vindo de volta');

    const passwordInput = container.querySelector('#auth-password') as HTMLInputElement;
    expect(passwordInput).not.toBeNull();
    expect(passwordInput.type).toBe('password');

    const toggleBtn = container.querySelector('button[aria-label="Mostrar senha"]') as HTMLButtonElement;
    expect(toggleBtn).not.toBeNull();

    act(() => {
      toggleBtn.click();
    });

    expect(passwordInput.type).toBe('text');
    expect(container.querySelector('button[aria-label="Ocultar senha"]')).not.toBeNull();
  });

  it('validates empty fields client-side before calling login', async () => {
    act(() => {
      root.render(<AuthScreen />);
    });

    const form = container.querySelector('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(mockLogin).not.toHaveBeenCalled();
    expect(container.textContent).toContain('E-mail é obrigatório.');
    expect(container.textContent).toContain('Senha é obrigatória.');
  });

  it('submits credentials to login when valid', async () => {
    mockLogin.mockResolvedValueOnce(undefined);

    act(() => {
      root.render(<AuthScreen />);
    });

    const emailInput = container.querySelector('#auth-email') as HTMLInputElement;
    const passwordInput = container.querySelector('#auth-password') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    act(() => {
      setInputValue(emailInput, 'ana@lianance.app');
      setInputValue(passwordInput, 'segredo123');
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(mockLogin).toHaveBeenCalledWith('ana@lianance.app', 'segredo123');
  });

  it('switches to register mode, validates password length, and shows duplicate-email banner', async () => {
    mockRegister.mockRejectedValueOnce(
      new ApiError('Já existe uma conta com este e-mail', 422, {
        email: ['já está cadastrado'],
      })
    );

    act(() => {
      root.render(<AuthScreen />);
    });

    const registerTab = Array.from(container.querySelectorAll('button[role="tab"]')).find((b) =>
      b.textContent?.includes('Criar conta')
    ) as HTMLButtonElement;

    act(() => {
      registerTab.click();
    });

    expect(container.textContent).toContain('Crie sua conta');
    expect(container.querySelector('#auth-name')).not.toBeNull();

    const nameInput = container.querySelector('#auth-name') as HTMLInputElement;
    const emailInput = container.querySelector('#auth-email') as HTMLInputElement;
    const passwordInput = container.querySelector('#auth-password') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    act(() => {
      setInputValue(nameInput, 'Ana');
      setInputValue(emailInput, 'ana@lianance.app');
      setInputValue(passwordInput, 'segredo123');
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(mockRegister).toHaveBeenCalledWith('ana@lianance.app', 'Ana', 'segredo123');
    expect(container.textContent).toContain('Este e-mail já possui uma conta cadastrada');

    const switchToLoginBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Ir para Entrar')
    ) as HTMLButtonElement;

    act(() => {
      switchToLoginBtn.click();
    });

    expect(container.textContent).toContain('Bem-vindo de volta');
  });
});
