import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, Church, Lock, Mail, Phone, ShieldCheck, User } from 'lucide-react';
import { api } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import { GraceHubLogo } from '../layout/Sidebar';
import { ChurchLogoLoader } from '../ui/ChurchLogoLoader';

interface AuthScreenProps {
  supabaseConfigured: boolean;
  needsChurchSetup?: boolean;
  defaultEmail?: string;
  onLocalEnter: () => void;
  onAuthenticated: () => void;
  onSetupChurch: (input: { churchName: string; fullName: string; phone?: string }) => Promise<void>;
}

export function AuthScreen({
  supabaseConfigured,
  needsChurchSetup = false,
  defaultEmail = '',
  onLocalEnter,
  onAuthenticated,
  onSetupChurch,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [registrationChecked, setRegistrationChecked] = useState(!supabaseConfigured);
  const [fullName, setFullName] = useState('');
  const [churchName, setChurchName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!supabaseConfigured) {
      setRegistrationOpen(false);
      setRegistrationChecked(true);
      return;
    }
    let active = true;
    api
      .getRegistrationStatus()
      .then((status) => {
        if (!active) return;
        const open = Boolean(status.registrationOpen);
        setRegistrationOpen(open);
        setRegistrationChecked(true);
        if (!open) {
          setMode((curr) => (curr === 'signup' ? 'login' : curr));
        }
      })
      .catch(() => {
        if (!active) return;
        setRegistrationOpen(false);
        setRegistrationChecked(true);
        setMode((curr) => (curr === 'signup' ? 'login' : curr));
      });
    return () => {
      active = false;
    };
  }, [supabaseConfigured, needsChurchSetup]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (needsChurchSetup) {
      if (!churchName.trim() || !fullName.trim()) {
        setError('Please enter your church name and administrator full name.');
        return;
      }
      setLoading(true);
      try {
        await onSetupChurch({
          churchName: churchName.trim(),
          fullName: fullName.trim(),
          phone: phone.trim(),
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to create church workspace.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!supabaseConfigured || !supabase) {
      onLocalEnter();
      return;
    }

    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        if (!password) {
          setError('Enter your password.');
          return;
        }
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
        onAuthenticated();
      } else if (mode === 'signup') {
        if (!registrationOpen) {
          setMode('login');
          throw new Error('Registration is closed. An administrator account already exists.');
        }
        if (!churchName.trim()) {
          setError('Enter your church name.');
          return;
        }
        if (!fullName.trim()) {
          setError('Enter your administrator full name.');
          return;
        }
        if (!password || password.length < 8) {
          setError('Password must be at least 8 characters.');
          return;
        }
        await api.registerInitialAdmin({
          churchName: churchName.trim(),
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          password,
        });
        // Immediately lock registration state in UI
        setRegistrationOpen(false);
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) {
          setMode('login');
          setPassword('');
          setNotice('Administrator account created and registration is now permanently closed. Please sign in.');
          return;
        }
        onAuthenticated();
      } else {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim());
        if (resetErr) throw resetErr;
        setNotice(`Password reset instructions have been sent to ${email.trim()}.`);
        setMode('login');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.toLowerCase().includes('already exists') || msg.toLowerCase().includes('permanently closed')) {
        setRegistrationOpen(false);
        setMode('login');
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-[#F7F5FA]">
      {loading && (
        <ChurchLogoLoader
          fullScreen
          overlay
          label={
            needsChurchSetup
              ? 'Setting up workspace...'
              : mode === 'login'
                ? 'Signing in...'
                : mode === 'signup'
                  ? 'Creating administrator account...'
                  : 'Sending reset link...'
          }
        />
      )}
      <div className="hidden lg:flex flex-col justify-between p-12 bg-[#35145E] text-white relative overflow-hidden">
        <img
          src="/src/assets/images/church_banner_sanctuary_1798291420089.jpg"
          alt="Church sanctuary"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-25"
        />
        <div className="relative z-10">
          <GraceHubLogo />
        </div>
        <div className="relative z-10 max-w-md">
          <blockquote className="font-serif italic text-3xl leading-snug">
            “Your word is a lamp for my feet, a light on my path.”
          </blockquote>
          <p className="mt-3 text-xs tracking-[0.16em] text-[#E8BD43] font-semibold">
            — PSALM 119:105
          </p>
          <p className="mt-6 text-sm text-[#E2D4F4] leading-relaxed">
            Empowering Churches Through Technology — unified member care, verified GH₵ giving, attendance analytics, ministries, and pastoral workflows.
          </p>
        </div>
        <div className="relative z-10 text-xs text-[#CBB7E3]">
          Nazareth Church Management System
        </div>
      </div>

      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white rounded-2xl border border-[#E8E4ED] p-8 shadow-sm">
          <div className="lg:hidden mb-6 flex justify-center">
            <div className="bg-[#35145E] rounded-2xl px-5 py-3">
              <GraceHubLogo />
            </div>
          </div>

          <h1 className="font-display text-2xl font-bold text-[#35145E]">
            {needsChurchSetup
              ? 'Set Up Your Church Workspace'
              : mode === 'login'
                ? 'Sign in to Nazareth'
                : mode === 'signup'
                  ? 'Initial Admin Setup'
                  : 'Reset Password'}
          </h1>
          <p className="text-sm text-[#777381] mt-1">
            {needsChurchSetup
              ? 'Enter your real church name and administrator details to initialize your database.'
              : mode === 'login'
                ? supabaseConfigured
                  ? 'Sign in with your credentials to access the administrator dashboard.'
                  : 'Supabase keys are not yet detected in this runtime. You can enter the clean workspace now and connect Supabase in Settings.'
                : mode === 'signup'
                  ? 'Create the first administrator account. Registration locks permanently right after setup.'
                  : 'Enter your email address to receive a password reset link.'}
          </p>

          {notice && (
            <div className="mt-4 p-3 rounded-xl bg-[#EAF8F1] border border-[#26A269]/30 text-xs font-medium text-[#1D7A4F] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {(needsChurchSetup || mode === 'signup') && (
              <>
                <div>
                  <label htmlFor="auth-church" className="block text-xs font-semibold text-[#292333] mb-1">
                    Church Name *
                  </label>
                  <div className="relative">
                    <Church className="w-4 h-4 text-[#777381] absolute left-3 top-3" />
                    <input
                      id="auth-church"
                      type="text"
                      required
                      value={churchName}
                      onChange={(e) => setChurchName(e.target.value)}
                      placeholder="Your church name"
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#E8E4ED] text-sm focus:outline-none focus:ring-2 focus:ring-[#4D2380]/25"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="auth-fullname" className="block text-xs font-semibold text-[#292333] mb-1">
                    Administrator Full Name *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#777381] absolute left-3 top-3" />
                    <input
                      id="auth-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Full name"
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#E8E4ED] text-sm focus:outline-none focus:ring-2 focus:ring-[#4D2380]/25"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="auth-phone" className="block text-xs font-semibold text-[#292333] mb-1">
                    Phone Number
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#777381] absolute left-3 top-3" />
                    <input
                      id="auth-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+233 ..."
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#E8E4ED] text-sm focus:outline-none focus:ring-2 focus:ring-[#4D2380]/25"
                    />
                  </div>
                </div>
              </>
            )}

            {!needsChurchSetup && (
              <div>
                <label htmlFor="auth-email" className="block text-xs font-semibold text-[#292333] mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#777381] absolute left-3 top-3" />
                  <input
                    id="auth-email"
                    type="email"
                    required={supabaseConfigured}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@yourchurch.org"
                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#E8E4ED] text-sm focus:outline-none focus:ring-2 focus:ring-[#4D2380]/25"
                  />
                </div>
              </div>
            )}

            {!needsChurchSetup && mode !== 'forgot' && supabaseConfigured && (
              <div>
                <label htmlFor="auth-password" className="block text-xs font-semibold text-[#292333] mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#777381] absolute left-3 top-3" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={mode === 'signup' ? 8 : undefined}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter your password'}
                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#E8E4ED] text-sm focus:outline-none focus:ring-2 focus:ring-[#4D2380]/25"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-xl bg-[#35145E] hover:bg-[#4D2380] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <span>
                {loading
                  ? 'Please wait...'
                  : needsChurchSetup
                    ? 'Initialize Workspace'
                    : !supabaseConfigured
                      ? 'Open Empty Workspace'
                      : mode === 'login'
                        ? 'Sign In'
                        : mode === 'signup'
                          ? 'Create Admin Account & Lock'
                          : 'Send Reset Link'}
              </span>
              <ArrowRight className="w-4 h-4 text-[#E8BD43]" />
            </button>
          </form>

          {!needsChurchSetup && supabaseConfigured && (
            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between text-xs">
                {mode === 'login' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => { setNotice(''); setError(''); setMode('forgot'); }}
                      className="font-semibold text-[#4D2380] hover:text-[#D9A91F]"
                    >
                      Forgot password?
                    </button>
                    {registrationChecked && registrationOpen && (
                      <button
                        type="button"
                        onClick={() => { setNotice(''); setError(''); setMode('signup'); }}
                        className="font-semibold text-[#4D2380] hover:text-[#D9A91F]"
                      >
                        Create initial admin account
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => { setNotice(''); setError(''); setMode('login'); }}
                    className="font-semibold text-[#4D2380] hover:text-[#D9A91F] mx-auto"
                  >
                    Back to Sign In
                  </button>
                )}
              </div>

              {registrationChecked && !registrationOpen && mode === 'login' && (
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#777381] pt-2 border-t border-[#E8E4ED]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#26A269] shrink-0" />
                  <span>New account registration is closed. Sign in with your authorized account.</span>
                </div>
              )}

              {registrationChecked && registrationOpen && mode === 'signup' && (
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#777381] pt-2 border-t border-[#E8E4ED]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#D9A91F] shrink-0" />
                  <span>One-time setup: once created, no additional accounts can be registered here.</span>
                </div>
              )}
            </div>
          )}
          {!window.nazarethDesktop?.isDesktop && (
            <div className="mt-5 pt-4 border-t border-[#E8E4ED] text-center">
              <a
                href="/download"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4D2380] hover:text-[#D9A91F] transition-colors"
              >
                <span>Download Windows Desktop App</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
