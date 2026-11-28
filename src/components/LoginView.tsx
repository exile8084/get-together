import { useState } from 'react';
import type { FormEvent } from 'react';
import { BookHeart, Eye, EyeOff, LoaderCircle, Lock } from 'lucide-react';
import { login } from '../api';
import type { AuthenticatedSession } from '../types';

interface LoginViewProps {
  appTitle: string;
  onLoggedIn: (session: AuthenticatedSession) => void;
}

export default function LoginView({ appTitle, onLoggedIn }: LoginViewProps) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    if (password === '') {
      setError('비밀번호를 입력해 주세요.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const session = await login(password);
      if (session.authenticated) {
        onLoggedIn(session);
      } else {
        setError('로그인에 실패했습니다.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '로그인에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-paper px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-accent-100 text-accent-600 shadow-sm">
            <BookHeart className="size-8" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{appTitle}</h1>
          <p className="mt-2 text-sm text-stone-500">함께한 순간들을 기록하는 우리만의 모임 일기장</p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm sm:p-6"
          noValidate
        >
          <label htmlFor="login-password" className="mb-2 block text-sm font-medium text-stone-700">
            비밀번호
          </label>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-stone-400"
              aria-hidden="true"
            />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              autoFocus
              placeholder="나만의 비밀번호를 입력하세요"
              className="w-full rounded-xl border border-stone-300 bg-stone-50 py-3 pr-11 pl-10 text-base text-ink outline-none transition placeholder:text-stone-400 focus:border-accent-400 focus:bg-white focus:ring-4 focus:ring-accent-100"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute top-1/2 right-1.5 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-600"
              aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>

          {error && (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-accent-500 py-3 font-semibold text-white shadow-sm transition hover:bg-accent-600 disabled:opacity-60"
          >
            {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
            {loading ? '확인 중...' : '들어가기'}
          </button>

          <p className="mt-4 text-center text-xs leading-relaxed text-stone-400">
            멤버별로 받은 비밀번호를 입력하면 자동으로 로그인됩니다.
          </p>
        </form>
      </div>
    </div>
  );
}
