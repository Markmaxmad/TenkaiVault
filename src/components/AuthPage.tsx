import { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, ExternalLink, Eye, EyeOff, Loader2, Sparkles } from 'lucide-react';
import {
  createGoogleOAuthNonce,
  getCurrentUser,
  googleClientId,
  isSupabaseConfigured,
  resendConfirmationEmail,
  resetUserPassword,
  signInUser,
  signInWithGoogle,
  signInWithGoogleIdToken,
  signUpUser,
  supabaseConfig,
  updateUserPassword,
} from '../lib/supabase.js';
import { UserProfile } from '../types/manga';

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleAccountsIdApi {
  initialize: (config: {
    client_id: string;
    nonce?: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    context?: 'signin' | 'signup' | 'use';
    ux_mode?: 'popup' | 'redirect';
    itp_support?: boolean;
    use_fedcm_for_prompt?: boolean;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type?: 'standard' | 'icon';
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      logo_alignment?: 'left' | 'center';
      width?: number;
      locale?: string;
    }
  ) => void;
  prompt: () => void;
  cancel?: () => void;
}

function getGoogleAccountsId(): GoogleAccountsIdApi | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { google?: { accounts?: { id?: GoogleAccountsIdApi } } }).google
    ?.accounts?.id;
}

let googleGsiScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (getGoogleAccountsId()) {
    return Promise.resolve();
  }
  if (googleGsiScriptPromise) {
    return googleGsiScriptPromise;
  }

  googleGsiScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-gsi="true"]');
    if (existing) {
      if (getGoogleAccountsId()) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('GSI script error')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.googleGsi = 'true';
    script.onload = () => resolve();
    script.onerror = () => {
      googleGsiScriptPromise = null;
      reject(new Error('GSI script load failed'));
    };
    document.head.appendChild(script);
  });

  return googleGsiScriptPromise;
}

interface AuthPageProps {
  mode: 'login' | 'register' | 'recovery';
  reasonMessage?: string | null;
  onModeChange: (m: 'login' | 'register') => void;
  onBack: () => void;
  onAuthSuccess: (user: UserProfile) => void;
}

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

/**
 * Patrón geométrico de cuadrícula sutil en las esquinas.
 */
function CornerGridPattern({ position }: { position: 'top-left' | 'bottom-right' }) {
  const cells = [
    1, 1, 1, 1, 1, 1, 0, 0,
    1, 1, 1, 1, 1, 0, 1, 0,
    1, 1, 1, 1, 0, 1, 1, 1,
    1, 1, 1, 0, 1, 1, 0, 0,
    1, 1, 0, 1, 0, 0, 0, 0,
    1, 0, 1, 0, 0, 0, 0, 0,
  ];

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute grid grid-cols-8 gap-0 opacity-85 ${
        position === 'top-left' ? 'left-0 top-0' : 'bottom-0 right-0 rotate-180'
      }`}
    >
      {cells.map((visible, idx) => (
        <div
          key={idx}
          className={`h-9 w-9 sm:h-11 sm:w-11 ${
            visible ? 'border border-white/[0.065] bg-white/[0.01]' : 'border border-transparent'
          }`}
        />
      ))}
    </div>
  );
}

export function AuthPage({
  mode,
  reasonMessage,
  onModeChange,
  onBack,
  onAuthSuccess,
}: AuthPageProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const googleButtonContainerRef = useRef<HTMLDivElement>(null);
  const googleRawNonceRef = useRef<string>('');
  const onAuthSuccessRef = useRef(onAuthSuccess);
  onAuthSuccessRef.current = onAuthSuccess;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [showResendConfirmation, setShowResendConfirmation] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleExternalUrl, setGoogleExternalUrl] = useState<string | null>(null);
  const [googleDisabledGuide, setGoogleDisabledGuide] = useState(false);
  const [gisReady, setGisReady] = useState(false);
  const [gisFailed, setGisFailed] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const isRecoveryMode = mode === 'recovery';
  const useGoogleNativePopup = Boolean(
    isSupabaseConfigured && googleClientId && !isRecoveryMode && !forgotMode && !gisFailed
  );

  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [mode, forgotMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack]);

  useEffect(() => {
    if (!useGoogleNativePopup) {
      setGisReady(false);
      return;
    }

    let cancelled = false;

    const setupGoogleAccountsPopup = async () => {
      try {
        await loadGoogleIdentityScript();
        if (cancelled) return;
        const googleId = getGoogleAccountsId();
        const container = googleButtonContainerRef.current;
        if (!googleId || !container) {
          setGisFailed(true);
          return;
        }

        const initWithFreshNonce = async () => {
          const { rawNonce, hashedNonce } = await createGoogleOAuthNonce();
          if (cancelled) return;
          googleRawNonceRef.current = rawNonce;

          googleId.initialize({
            client_id: googleClientId,
            nonce: hashedNonce,
            auto_select: false,
            cancel_on_tap_outside: true,
            context: mode === 'register' ? 'signup' : 'signin',
            ux_mode: 'popup',
            itp_support: true,
            use_fedcm_for_prompt: true,
            callback: async (response) => {
              if (cancelled || !response?.credential) return;
              setError('');
              setInfoMsg('');
              setGoogleDisabledGuide(false);
              setGoogleLoading(true);
              try {
                const { user } = await signInWithGoogleIdToken({
                  token: response.credential,
                  nonce: googleRawNonceRef.current,
                });
                if (!cancelled && user) {
                  onAuthSuccessRef.current(user);
                }
              } catch (err) {
                if (cancelled) return;
                const code = (err as { code?: string })?.code;
                if (code === 'provider_disabled') {
                  setGoogleDisabledGuide(true);
                }
                setError(
                  err instanceof Error ? err.message : 'No se pudo iniciar sesión con Google.'
                );
                await initWithFreshNonce();
              } finally {
                if (!cancelled) {
                  setGoogleLoading(false);
                }
              }
            },
          });

          const targetWidth = Math.min(380, Math.max(260, container.offsetWidth || 360));
          container.innerHTML = '';
          googleId.renderButton(container, {
            type: 'standard',
            theme: 'filled_black',
            size: 'large',
            shape: 'rectangular',
            text: 'continue_with',
            locale: 'es',
            logo_alignment: 'left',
            width: targetWidth,
          });
          setGisReady(true);

          try {
            googleId.prompt();
          } catch {
            // One Tap opcional; la ventana emergente también se abre al pulsar el botón oficial
          }
        };

        await initWithFreshNonce();
      } catch {
        if (!cancelled) {
          setGisFailed(true);
          setGisReady(false);
        }
      }
    };

    void setupGoogleAccountsPopup();

    return () => {
      cancelled = true;
      try {
        getGoogleAccountsId()?.cancel?.();
      } catch {
        // Ignorar errores al desmontar prompt
      }
    };
  }, [useGoogleNativePopup, mode]);

  const handleResendConfirmation = async () => {
    if (!email.trim() || !email.includes('@')) {
      setError('Introduce tu correo electrónico arriba para reenviar el enlace.');
      return;
    }
    setError('');
    setResendingEmail(true);
    try {
      await resendConfirmationEmail(email.trim());
      setInfoMsg('Enlace de confirmación reenviado. Revisa tu bandeja de entrada o spam.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo reenviar el correo.');
    } finally {
      setResendingEmail(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setShowResendConfirmation(false);

    if (isRecoveryMode) {
      if (password.length < 6) {
        setError('La nueva contraseña debe tener al menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Las contraseñas no coinciden.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await updateUserPassword(password);
        if (res.user) {
          onAuthSuccess(res.user);
        } else {
          setInfoMsg('Contraseña actualizada. Ya puedes iniciar sesión.');
          onModeChange('login');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo actualizar la contraseña.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!email.trim() || !email.includes('@')) {
      setError('Introduce un correo electrónico válido.');
      return;
    }

    if (forgotMode) {
      setSubmitting(true);
      try {
        const res = await resetUserPassword(email.trim());
        setInfoMsg(
          res.isDemo
            ? 'Modo demostración: simula el envío de recuperación a tu correo.'
            : 'Te enviamos un enlace a tu correo para restablecer tu contraseña.'
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo enviar el correo.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (mode === 'register' && !name.trim()) {
      setError('Indica tu nombre o alias.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'register') {
        const result = await signUpUser({
          name: name.trim(),
          email: email.trim(),
          password,
        });
        if (result.needsEmailConfirmation) {
          setShowResendConfirmation(true);
          setInfoMsg(
            'Cuenta creada. Revisa tu bandeja de correo para confirmar el enlace y luego inicia sesión.'
          );
          setSubmitting(false);
          return;
        }
        onAuthSuccess(result.user);
      } else {
        const loggedUser = await signInUser({
          email: email.trim(),
          password,
        });
        if (loggedUser) {
          onAuthSuccess(loggedUser);
        }
      }
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'email_not_confirmed') {
        setShowResendConfirmation(true);
      }
      setError(err instanceof Error ? err.message : 'No se pudo completar la operación.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleConnect = async () => {
    setError('');
    setInfoMsg('');
    setGoogleExternalUrl(null);
    setGoogleDisabledGuide(false);
    setGoogleLoading(true);
    try {
      const result = await signInWithGoogle();
      if (result.needsExternalTab && result.url) {
        setGoogleExternalUrl(result.url);
        setGoogleLoading(false);
        return;
      }
      if (!result.redirected && result.user) {
        onAuthSuccess(result.user);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'provider_disabled') {
        setGoogleDisabledGuide(true);
      }
      setError(err instanceof Error ? err.message : 'No se pudo conectar con Google.');
      setGoogleLoading(false);
    }
  };

  return (
    <div
      ref={scrollContainerRef}
      className="fixed inset-0 z-50 overflow-y-auto overflow-x-hidden overscroll-y-contain bg-[#09090F] text-white"
    >
      <div className="relative flex min-h-full w-full flex-col justify-between px-4 pb-6 pt-12 sm:px-8">
        {/* Cuadrículas geométricas de esquina */}
        <CornerGridPattern position="top-left" />
        <CornerGridPattern position="bottom-right" />

        {/* Resplandor violeta muy sutil en el centro */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(124,58,237,0.12)_0%,transparent_70%)] blur-3xl"
        />

        {/* Barra superior discreta para volver */}
        <div className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-md border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-xs font-medium text-[#9CA3AF] transition-colors hover:border-white/25 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Volver a Tenkai Vault</span>
          </button>
        </div>

        {/* Contenedor central minimalista */}
        <motion.main
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 mx-auto my-auto w-full max-w-[380px] py-8"
        >
          {/* Logo PNG 100% transparente centrado + Titular */}
          <div className="flex flex-col items-center text-center">
            <img
              src="./assets/aistudio/logo_tenkai_vault_png_7c621237.png"
              alt="Logo Tenkai Vault"
              className="h-12 w-auto object-contain bg-transparent"
            />
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-white sm:text-[26px]">
              {isRecoveryMode
                ? 'Define tu nueva contraseña'
                : forgotMode
                  ? 'Recupera tu contraseña'
                  : mode === 'login'
                    ? 'Inicia sesión en Tenkai Vault'
                    : 'Crea tu cuenta en Tenkai Vault'}
            </h1>
          </div>

          {!isSupabaseConfigured && (
            <div className="mt-4 rounded-md border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200">
              <strong>Modo demostración:</strong> añade{' '}
              <code className="text-amber-100">VITE_SUPABASE_URL</code> y{' '}
              <code className="text-amber-100">VITE_SUPABASE_ANON_KEY</code> en tus secretos de
              entorno para probar el acceso real con tu proyecto de Supabase.
            </div>
          )}

          {reasonMessage && !forgotMode && !isRecoveryMode && (
            <div className="mt-4 flex items-start gap-2 rounded-md border border-violet-400/30 bg-[#7C3AED]/12 px-3.5 py-2.5 text-xs leading-relaxed text-violet-100">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-300" />
              <span>{reasonMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {!forgotMode && !isRecoveryMode && mode === 'register' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-300">
                  Nombre o alias
                </label>
                <input
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Kenji"
                  className="h-10 w-full rounded-[4px] border border-white/15 bg-[#0D0D16] px-3 text-sm text-white placeholder-gray-500 transition-colors focus:border-white/45 focus:outline-none"
                />
              </div>
            )}

            {!isRecoveryMode && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-300">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="h-10 w-full rounded-[4px] border border-white/15 bg-[#0D0D16] px-3 text-sm text-white placeholder-gray-500 transition-colors focus:border-white/45 focus:outline-none"
                />
              </div>
            )}

            {!forgotMode && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-300">
                  {isRecoveryMode ? 'Nueva contraseña' : 'Contraseña'}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={
                      isRecoveryMode || mode === 'register' ? 'new-password' : 'current-password'
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-10 w-full rounded-[4px] border border-white/15 bg-[#0D0D16] pl-3 pr-10 text-sm text-white placeholder-gray-500 transition-colors focus:border-white/45 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {isRecoveryMode && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-300">
                  Repetir nueva contraseña
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-10 w-full rounded-[4px] border border-white/15 bg-[#0D0D16] px-3 text-sm text-white placeholder-gray-500 transition-colors focus:border-white/45 focus:outline-none"
                />
              </div>
            )}

            {!forgotMode && !isRecoveryMode && mode === 'login' && (
              <div className="flex justify-start">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setInfoMsg('');
                    setShowResendConfirmation(false);
                    setForgotMode(true);
                  }}
                  className="text-xs text-[#9CA3AF] transition-colors hover:text-white"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
            )}

            {error && <p className="text-xs font-medium text-rose-400">{error}</p>}
            {infoMsg && <p className="text-xs font-medium text-emerald-300">{infoMsg}</p>}

            {showResendConfirmation && isSupabaseConfigured && (
              <button
                type="button"
                onClick={handleResendConfirmation}
                disabled={resendingEmail}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-[4px] border border-violet-400/35 bg-[#7C3AED]/15 text-xs font-semibold text-violet-200 transition-colors hover:bg-[#7C3AED]/25 disabled:opacity-60"
              >
                {resendingEmail && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Reenviar correo de confirmación</span>
              </button>
            )}

            <button
              type="submit"
              disabled={submitting || googleLoading}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-[4px] bg-white text-sm font-semibold text-[#0B0B14] transition-colors hover:bg-gray-200 disabled:opacity-70"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {isRecoveryMode
                  ? 'Guardar nueva contraseña'
                  : forgotMode
                    ? 'Enviar enlace de recuperación'
                    : mode === 'login'
                      ? 'Iniciar sesión'
                      : 'Crear cuenta gratis'}
              </span>
            </button>
          </form>

          {isRecoveryMode ? (
            <p className="mt-5 text-center text-xs text-[#9CA3AF]">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setInfoMsg('');
                  onModeChange('login');
                }}
                className="font-medium text-violet-300 hover:text-white"
              >
                Volver a iniciar sesión
              </button>
            </p>
          ) : forgotMode ? (
            <p className="mt-5 text-center text-xs text-[#9CA3AF]">
              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setError('');
                  setInfoMsg('');
                }}
                className="font-medium text-violet-300 hover:text-white"
              >
                Volver a iniciar sesión
              </button>
            </p>
          ) : (
            <>
              {/* Separador limpio "O continúa con" */}
              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-white/15" />
                <span className="text-xs text-[#9CA3AF]">O continúa con</span>
                <div className="h-px flex-1 bg-white/15" />
              </div>

              {/* Botón nativo de cuentas de Google (GIS) o respaldo OAuth */}
              {useGoogleNativePopup ? (
                <div className="relative">
                  <div
                    ref={googleButtonContainerRef}
                    className={`flex min-h-[42px] w-full items-center justify-center overflow-hidden rounded-[4px] ${
                      googleLoading ? 'pointer-events-none opacity-60' : ''
                    } ${gisReady ? '' : 'hidden'}`}
                  />
                  {!gisReady && (
                    <button
                      type="button"
                      onClick={handleGoogleConnect}
                      disabled={googleLoading || submitting}
                      className="flex h-10 w-full items-center justify-center gap-2.5 rounded-[4px] border border-white/15 bg-[#10101C] text-sm font-medium text-white transition-colors hover:border-white/30 hover:bg-white/[0.08] disabled:opacity-70"
                    >
                      <GoogleIcon />
                      <span>Conectar rápido con Google</span>
                    </button>
                  )}
                  {googleLoading && (
                    <div className="mt-2 flex items-center justify-center gap-2 text-xs text-violet-200">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Iniciando sesión con tu cuenta de Google...</span>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleGoogleConnect}
                  disabled={googleLoading || submitting}
                  className="flex h-10 w-full items-center justify-center gap-2.5 rounded-[4px] border border-white/15 bg-[#10101C] text-sm font-medium text-white transition-colors hover:border-white/30 hover:bg-white/[0.08] disabled:opacity-70"
                >
                  {googleLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin text-violet-300" />
                  ) : (
                    <GoogleIcon />
                  )}
                  <span>Conectar rápido con Google</span>
                </button>
              )}

              {googleDisabledGuide && isSupabaseConfigured && (
                <div className="mt-3 rounded-md border border-amber-400/25 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
                  <p className="font-semibold text-amber-200">
                    Cómo activar Google en tu Supabase:
                  </p>
                  <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[11px] text-amber-100/90">
                    <li>
                      En <strong>Supabase → Authentication → Providers → Google</strong>, activa{' '}
                      <strong>Enable Sign in with Google</strong> y pega tu Client ID y Client Secret
                      de Google Cloud.
                    </li>
                    <li>
                      En Google Cloud OAuth (tipo <strong>Aplicación web</strong>) añade esta URL de
                      retorno:{' '}
                      <code className="break-all rounded bg-black/35 px-1 py-0.5 text-[10px] text-white">
                        {supabaseConfig.url}/auth/v1/callback
                      </code>
                    </li>
                    <li>
                      En <strong>Supabase → URL Configuration → Redirect URLs</strong> añade:{' '}
                      <code className="break-all rounded bg-black/35 px-1 py-0.5 text-[10px] text-white">
                        {typeof window !== 'undefined'
                          ? `${window.location.origin}${window.location.pathname}`
                          : ''}
                      </code>
                    </li>
                  </ol>
                </div>
              )}

              {googleExternalUrl && (
                <div className="mt-3 rounded-md border border-violet-400/30 bg-[#7C3AED]/12 p-3 text-xs leading-relaxed text-violet-100">
                  <p>
                    Para abrir la ventana de cuentas de Google automáticamente aquí dentro añade{' '}
                    <code className="rounded bg-black/35 px-1 py-0.5 text-[10px] text-white">
                      VITE_GOOGLE_CLIENT_ID
                    </code>{' '}
                    en tus secretos, o continúa en una nueva pestaña:
                  </p>
                  <a
                    href={googleExternalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[4px] bg-[#7C3AED] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#6D28D9]"
                  >
                    <span>Continuar con Google en nueva pestaña</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                  <p className="mt-2 text-[11px] leading-relaxed text-violet-200/85">
                    Si Google muestra <em>&ldquo;Acceso bloqueado: La solicitud no es válida&rdquo;</em>,
                    verifica en Google Cloud que tu cliente sea <strong>Aplicación web</strong>,
                    tenga la URI{' '}
                    <code className="break-all rounded bg-black/35 px-1 py-0.5 text-[10px] text-white">
                      {supabaseConfig.url}/auth/v1/callback
                    </code>{' '}
                    y tu correo esté en <strong>Usuarios de prueba</strong> (o la app publicada).
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      setError('');
                      setInfoMsg('');
                      const u = await getCurrentUser();
                      if (u && !u.isDemo) {
                        onAuthSuccess(u);
                      } else {
                        setInfoMsg(
                          'Tu navegador aísla las cookies de la vista previa frente a la pestaña nueva; puedes continuar directamente en la pestaña que se abrió.'
                        );
                      }
                    }}
                    className="mt-2 inline-flex h-8 w-full items-center justify-center rounded-[4px] border border-white/15 bg-white/[0.04] px-3 text-[11px] font-medium text-gray-200 transition-colors hover:bg-white/[0.08]"
                  >
                    Ya inicié sesión, verificar aquí
                  </button>
                </div>
              )}

              <p className="mt-6 text-center text-xs text-[#9CA3AF]">
                {mode === 'login' ? '¿No tienes una cuenta?' : '¿Ya tienes una cuenta?'}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setInfoMsg('');
                    setShowResendConfirmation(false);
                    setGoogleExternalUrl(null);
                    setGoogleDisabledGuide(false);
                    onModeChange(mode === 'login' ? 'register' : 'login');
                  }}
                  className="font-medium text-violet-300 hover:text-white"
                >
                  {mode === 'login' ? 'Regístrate' : 'Inicia sesión'}
                </button>
              </p>
            </>
          )}
        </motion.main>

        {/* Pie discreto */}
        <div className="relative z-10 pb-2 text-center text-[11px] text-gray-500">
          Tenkai Vault · Acceso seguro
        </div>
      </div>
    </div>
  );
}
