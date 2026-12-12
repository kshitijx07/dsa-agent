import React, { useState, useEffect } from 'react';
import { Eye, EyeOff, ArrowLeft, RefreshCw, AlertCircle } from 'lucide-react';
import { loginRequest, registerRequest } from '../utils/apiClient';

export default function AuthPage({
  initialMode = 'login',
  onModeChange,
  onAuthSuccess,
  onCancel,
}) {
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setMode(initialMode);
    setError('');
  }, [initialMode]);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    onModeChange?.(nextMode);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (mode === 'signup') {
      if (name.trim().length < 2) {
        setError('Name must be at least 2 characters.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      const session =
        mode === 'login'
          ? await loginRequest({ email: email.trim(), password })
          : await registerRequest({ name: name.trim(), email: email.trim(), password });
      onAuthSuccess?.(session);
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center px-4 py-10 transition-colors">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center space-y-2">
          <span className="w-9 h-9 rounded-xl bg-gradient-to-tr from-sky-500 to-teal-400 shadow-md shadow-sky-500/20 flex items-center justify-center mx-auto">
            <span className="w-3.5 h-3.5 rounded-sm bg-white/95 rotate-45" />
          </span>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
            {mode === 'login' ? 'Welcome back' : 'Create account'}
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {mode === 'login'
              ? 'Sign in to access saved threads and workspace tools.'
              : 'Create your DSA Studio account.'}
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-3xl bg-white dark:bg-[#13151b] border border-zinc-200/80 dark:border-zinc-800/80 p-6 space-y-4 shadow-sm dark:shadow-none"
        >
          {error && (
            <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'signup' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                autoComplete="name"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:border-sky-500"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">Password</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={mode === 'signup' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                className="w-full px-3.5 pr-10 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:border-sky-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-2.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {mode === 'signup' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">Confirm password</label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                autoComplete="new-password"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:border-sky-500"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-black hover:opacity-90 disabled:opacity-50 text-sm font-semibold flex items-center justify-center gap-2 transition-opacity"
          >
            {loading && <RefreshCw className="w-4 h-4 animate-spin" />}
            {mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <div className="text-center space-y-3 text-xs text-zinc-500 dark:text-zinc-400">
          {mode === 'login' ? (
            <p>
              No account yet?{' '}
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className="text-sky-600 dark:text-sky-400 hover:underline font-medium"
              >
                Sign up
              </button>
            </p>
          ) : (
            <p>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="text-sky-600 dark:text-sky-400 hover:underline font-medium"
              >
                Sign in
              </button>
            </p>
          )}

          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
