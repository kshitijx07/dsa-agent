import React, { useState, useEffect } from 'react';
import { Eye, EyeOff, ArrowLeft, RefreshCw, AlertCircle } from 'lucide-react';
import BrandLogo from './BrandLogo';
import { PageHolidayTrack } from './Holiday3DScene';
import { loginRequest, registerRequest } from '../utils/apiClient';

export default function AuthPage({
  initialMode = 'login',
  notice = '',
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
    <div className="min-h-[calc(100dvh-3.5rem)] text-[var(--text-primary)] flex items-center justify-center px-3 sm:px-6 py-6 sm:py-10 transition-colors relative overflow-hidden">
      <PageHolidayTrack page="auth" />
      <div className="w-full max-w-[400px] sm:max-w-md space-y-5 sm:space-y-6 relative z-10">
        <div className="text-center space-y-2">
          <BrandLogo size={44} className="mx-auto shadow-md" />
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            {mode === 'login' ? 'Welcome back' : 'Create account'}
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            {mode === 'login'
              ? 'Sign in to access saved threads and workspace tools.'
              : 'Create your DSA Studio account.'}
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl sm:rounded-3xl surface-card p-5 sm:p-6 space-y-4 shadow-sm dark:shadow-none"
        >
          {notice && !error && (
            <div className="p-3 rounded-2xl bg-[var(--primary-soft)] border border-[var(--primary)]/35 text-xs text-[var(--primary-link)] text-center font-medium">
              {notice}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'signup' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--text-primary)]">Name</label>
              <input aria-label="Your name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                autoComplete="name"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)]"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-primary)]">Email</label>
            <input aria-label="Email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-primary)]">Password</label>
            <div className="relative">
              <input aria-label="Password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={mode === 'signup' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                className="w-full px-3.5 pr-10 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)]"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-2.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {mode === 'signup' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--text-primary)]">Confirm password</label>
              <input aria-label="Confirm password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                autoComplete="new-password"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--primary)]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] hover:opacity-90 disabled:opacity-50 text-sm font-semibold flex items-center justify-center gap-2 transition-opacity"
          >
            {loading && <RefreshCw className="w-4 h-4 animate-spin" />}
            {mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <div className="text-center space-y-3 text-xs text-[var(--text-secondary)]">
          {mode === 'login' ? (
            <p>
              No account yet?{' '}
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className="text-[var(--primary-link)] hover:underline font-semibold"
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
                className="text-[var(--primary-link)] hover:underline font-semibold"
              >
                Sign in
              </button>
            </p>
          )}

          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to overview
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
