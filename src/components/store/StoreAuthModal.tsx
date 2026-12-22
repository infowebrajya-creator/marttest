import React, { useState } from 'react';
import { X, Mail, Lock, User, Phone, ShieldCheck, Loader2 } from 'lucide-react';
import { useStorefrontStore } from '../../store/useStorefrontStore';
import { getSupabaseClient } from '../../lib/supabase';

interface StoreAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  storeName?: string;
}

export const StoreAuthModal: React.FC<StoreAuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  storeName = 'WebRajya Mart',
}) => {
  const { signIn, signUp, isAuthLoading } = useStorefrontStore();
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [sendingReset, setSendingReset] = useState(false);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (mode === 'forgot') {
      const cleanEmail = email.trim();
      if (!cleanEmail) {
        setError('Please enter your email address.');
        return;
      }
      const client = getSupabaseClient();
      if (!client) {
        setError('Supabase is not configured.');
        return;
      }
      setSendingReset(true);
      const { error: resetErr } = await client.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
      });
      setSendingReset(false);
      if (resetErr) {
        setError(resetErr.message || 'Could not send reset email.');
        return;
      }
      setInfo('Password reset link sent! Please check your email inbox.');
      return;
    }

    if (mode === 'login') {
      const res = await signIn(email, password);
      if (!res.success) {
        setError(res.error || 'Invalid email or password');
        return;
      }
      onSuccess?.();
      onClose();
      return;
    }

    if (!name.trim() || !mobile.trim()) {
      setError('Please enter your full name and mobile number for COD delivery.');
      return;
    }

    const res = await signUp({ name, mobile, email, password });
    if (!res.success) {
      setError(res.error || 'Could not create account');
      return;
    }
    if (res.needsEmailConfirm) {
      setInfo('Account created! Please check your email to confirm, then sign in.');
      setMode('login');
      return;
    }
    onSuccess?.();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#14181F]/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-xl overflow-hidden border border-[#14181F]/10">
        <div className="bg-[#FAF9F6] border-b border-[#14181F]/8 p-6 relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-5 right-5 p-1.5 rounded-lg hover:bg-[#14181F]/8 text-[#14181F]/60 cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
          <div className="flex items-center gap-1.5 text-[#0C831F] text-xs font-medium">
            <ShieldCheck className="w-4 h-4" strokeWidth={1.5} />
            <span>{storeName}</span>
          </div>
          <h2 className="text-lg font-semibold text-[#14181F] mt-1.5">
            {mode === 'login'
              ? 'Sign in to your account'
              : mode === 'forgot'
              ? 'Reset your password'
              : 'Create a customer account'}
          </h2>
          <p className="text-xs text-[#14181F]/60 mt-1">
            {mode === 'login'
              ? 'Place Cash on Delivery orders and track deliveries'
              : mode === 'forgot'
              ? 'Enter your email and we will send you a password reset link'
              : 'Quick sign-up for doorstep Cash on Delivery'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="flex rounded-lg bg-[#FAF9F6] border border-[#14181F]/8 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setInfo(null);
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'login' ? 'bg-white text-[#14181F] shadow-2xs' : 'text-[#14181F]/55'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
                setInfo(null);
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'signup' ? 'bg-white text-[#14181F] shadow-2xs' : 'text-[#14181F]/55'
              }`}
            >
              Create account
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}
          {info && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
              {info}
            </div>
          )}

          {mode === 'signup' && (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Rahul Sharma"
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#2161E8]/25"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mobile Number (for Delivery)</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    required
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#2161E8]/25"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-[#14181F]/80 mb-1">Email address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#14181F]/40 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#14181F]/12 focus:outline-none focus:ring-2 focus:ring-[#0C831F]/20"
              />
            </div>
          </div>

          {mode !== 'forgot' && (
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-[#14181F]/80">Password</label>
              {mode === 'login' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot');
                    setError(null);
                    setInfo(null);
                  }}
                  className="text-xs font-medium text-[#0C831F] hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#14181F]/40 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#14181F]/12 focus:outline-none focus:ring-2 focus:ring-[#0C831F]/20"
              />
            </div>
          </div>
          )}

          <button
            type="submit"
            disabled={isAuthLoading || sendingReset}
            className="w-full py-2.5 rounded-lg bg-[#0C831F] hover:bg-[#0A6C19] text-white font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
          >
            {(isAuthLoading || sendingReset) && <Loader2 className="w-4 h-4 animate-spin" />}
            {mode === 'login'
              ? 'Sign in'
              : mode === 'forgot'
              ? 'Send reset link'
              : 'Create account'}
          </button>

          {mode === 'forgot' && (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setInfo(null);
              }}
              className="w-full text-center text-xs font-medium text-[#14181F]/65 hover:text-[#14181F] cursor-pointer"
            >
              Back to sign in
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
