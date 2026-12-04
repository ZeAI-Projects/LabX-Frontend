import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Check, Eye, EyeOff, Mail, RefreshCw } from 'lucide-react';
import { useAuth } from '../../../hooks/use_auth.js';
import { sessionStore } from '../../../services/storage/local_storage.js';
import { useAuthEffects } from '../components/gamified/useAuthEffects';
import { validatePassword } from '../validation/auth_validation.js';
import { PasswordRecoveryShell } from './ForgotPassword';
import { VerificationCodeInput } from '../components/VerificationCodeInput.jsx';

const RECOVERY_KEY = 'labx_password_recovery';

function isRecoveryContext(value) {
  return typeof value?.email === 'string'
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)
    && typeof value.challengeId === 'string'
    && Number.isFinite(value.expiresAt);
}

function matchesRecovery(saved, recovery) {
  return saved?.email === recovery.email
    && saved?.challengeId === recovery.challengeId
    && saved?.expiresAt === recovery.expiresAt;
}

export function ResetPassword() {
  const navigate = useNavigate();
  const [recovery, setRecovery] = useState(() => {
    const saved = sessionStore.readJSON(RECOVERY_KEY);
    return isRecoveryContext(saved) ? saved : null;
  });
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [codeStatus, setCodeStatus] = useState('idle');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const codeInput = useRef(null);
  const passwordInput = useRef(null);
  const confirmInput = useRef(null);
  const pending = useRef(false);
  const verificationRequest = useRef(0);
  const { requestPasswordReset, verifyPasswordResetCode, resetPassword } = useAuth();
  const { isMounted } = useAuthEffects();
  const busy = loading || resending;
  const passwordsLocked = busy || codeStatus !== 'verified';

  useEffect(() => {
    if (resendMessage) codeInput.current?.focus();
  }, [resendMessage]);

  useEffect(() => {
    if (codeStatus !== 'verified' || !recovery) return;
    const timer = window.setTimeout(() => {
      setCodeStatus('invalid');
      setErrors(current => ({ ...current, code: 'This verification code has expired. Request a new code.' }));
    }, Math.max(0, recovery.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [codeStatus, recovery]);

  const verifyCode = async (value) => {
    const request = ++verificationRequest.current;
    setCodeStatus('checking');
    try {
      await verifyPasswordResetCode(recovery.email, value, recovery.challengeId);
      if (!isMounted() || request !== verificationRequest.current) return false;
      setCodeStatus('verified');
      return true;
    } catch (verificationError) {
      if (isMounted() && request === verificationRequest.current) {
        setCodeStatus('invalid');
        setErrors(current => ({ ...current, code: verificationError.message || 'This verification code is invalid. Please try again.' }));
      }
      return false;
    }
  };

  const handleCodeChange = (value) => {
    ++verificationRequest.current;
    setCode(value);
    setCodeStatus('idle');
    setErrors(current => ({ ...current, code: '' }));
    setResendMessage('');
    if (/^\d{6}$/.test(value)) void verifyCode(value);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (pending.current || !recovery || codeStatus !== 'verified') return;
    const nextErrors = {};
    if (!/^\d{6}$/.test(code)) {
      nextErrors.code = code ? 'Enter a valid 6-digit verification code.' : 'Please enter the 6-digit verification code.';
    } else if (errors.code) {
      nextErrors.code = errors.code;
    }
    const passwordError = password ? validatePassword(password) : 'New password is required.';
    if (passwordError) nextErrors.password = passwordError;
    if (!confirmPassword || password !== confirmPassword) {
      nextErrors.confirmPassword = confirmPassword ? 'Passwords do not match.' : 'Please confirm your new password.';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      const firstInput = nextErrors.code ? codeInput : nextErrors.password ? passwordInput : confirmInput;
      firstInput.current?.focus();
      return;
    }
    pending.current = true;
    setLoading(true);
    setResendMessage('');
    try {
      await resetPassword(recovery.email, code, password, recovery.challengeId);
      if (matchesRecovery(sessionStore.readJSON(RECOVERY_KEY), recovery)) {
        sessionStore.removeItem(RECOVERY_KEY);
      }
      if (!isMounted()) return;
      navigate('/login', { replace: true, state: { passwordReset: true, email: recovery.email } });
    } catch (resetError) {
      if (isMounted()) {
        const field = resetError.field === 'password' ? 'password' : 'code';
        setErrors(current => ({ ...current, [field]: resetError.message || 'We couldn’t reset your password. Please try again.' }));
        if (field === 'code') setCodeStatus('invalid');
        (field === 'password' ? passwordInput : codeInput).current?.focus();
      }
    } finally {
      pending.current = false;
      if (isMounted()) setLoading(false);
    }
  };

  const handleResend = async () => {
    if (pending.current || !recovery) return;
    pending.current = true;
    ++verificationRequest.current;
    setCodeStatus('idle');
    setResending(true);
    setErrors(current => ({ ...current, code: '' }));
    setResendMessage('');
    try {
      const nextRecovery = await requestPasswordReset(recovery.email);
      if (matchesRecovery(sessionStore.readJSON(RECOVERY_KEY), recovery)) {
        sessionStore.writeJSON(RECOVERY_KEY, nextRecovery);
      }
      if (!isMounted()) return;
      setRecovery(nextRecovery);
      setCode('');
      setResendMessage('Verification code resent.');
    } catch (resendError) {
      if (isMounted()) setErrors(current => ({ ...current, code: resendError.message || 'We couldn’t send the verification code. Please try again.' }));
    } finally {
      pending.current = false;
      if (isMounted()) {
        setResending(false);
      }
    }
  };

  return (
    <PasswordRecoveryShell title="Reset your password" subtitle="Enter your 6-digit verification code, then choose a new password." step={2}>
      {!recovery ? (
        <>
          <div className="auth-error-banner" role="alert"><AlertCircle size={17} /><span>Enter your registered email first to request a 6-digit verification code.</span></div>
          <Link className="btn-warp-create" to="/forgot-password">Request a new code<ArrowRight size={18} aria-hidden="true" /></Link>
        </>
      ) : (
        <>
          <div className="recovery-account">
            <Mail size={17} aria-hidden="true" />
            <span>{recovery.email}</span>
            <Link className="login-link" to="/forgot-password" onClick={() => sessionStore.removeItem(RECOVERY_KEY)}>Change email</Link>
          </div>
          <form onSubmit={handleSubmit} aria-busy={busy} noValidate>
            <div className="gamified-field-group">
              <label className="gamified-field-label" id="reset-code-label" htmlFor="reset-code-0">Enter your 6-digit verification code<span className="required-mark" aria-hidden="true" /></label>
              <div className="recovery-code-row">
                <VerificationCodeInput ref={codeInput} labelId="reset-code-label" value={code} disabled={busy} readOnly={codeStatus === 'verified'} invalid={Boolean(errors.code)} describedBy={`recovery-code-hint${errors.code ? ' reset-code-error' : ''}`} onChange={handleCodeChange} />
                <span className="recovery-code-status" role="status" aria-live="polite">
                  {codeStatus === 'verified' && <Check size={20} aria-label="Verification code verified" />}
                  {codeStatus === 'checking' && <RefreshCw size={16} aria-label="Checking verification code" />}
                </span>
              </div>
              {errors.code && <p id="reset-code-error" className="auth-field-error" role="alert">{errors.code}</p>}
              <div className="recovery-code-help">
                <p className="auth-field-hint" id="recovery-code-hint">Code expires in 10 mins.</p>
                <button type="button" className="login-link recovery-resend" disabled={busy} onClick={handleResend}>
                  <RefreshCw size={13} aria-hidden="true" />{resending ? 'Sending code…' : 'Resend code'}
                </button>
              </div>
              {resendMessage && <p className="recovery-status" role="status">{resendMessage}</p>}
            </div>
            <fieldset className="recovery-password-fields" disabled={passwordsLocked} aria-label="New password">
            <div className="gamified-field-group">
              <label className="gamified-field-label" htmlFor="reset-password">Enter New Password<span className="required-mark" aria-hidden="true" /></label>
              <div className="gamified-input-wrap">
                <input
                  ref={passwordInput}
                  id="reset-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  className="gamified-input"
                  required
                  minLength={9}
                  maxLength={20}
                  disabled={busy}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={`reset-password-requirements${errors.password ? ' reset-password-error' : ''}`}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setErrors(current => ({ ...current, password: '', confirmPassword: '' }));
                  }}
                  placeholder={passwordsLocked ? 'Verify your code to unlock' : 'Enter your new password'}
                />
                <button type="button" className="input-action-icon" disabled={busy} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {errors.password && <p id="reset-password-error" className="auth-field-error" role="alert">{errors.password}</p>}
              <p className="auth-field-hint recovery-password-hint" id="reset-password-requirements">9–20 characters with uppercase, lowercase, a number, and a special character.</p>
            </div>
            <div className="gamified-field-group">
              <label className="gamified-field-label" htmlFor="reset-confirm-password">Confirm New Password<span className="required-mark" aria-hidden="true" /></label>
              <div className="gamified-input-wrap">
                <input
                  ref={confirmInput}
                  id="reset-confirm-password"
                  name="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  className="gamified-input"
                  required
                  minLength={9}
                  maxLength={20}
                  disabled={busy}
                  aria-invalid={Boolean(errors.confirmPassword)}
                  aria-describedby={errors.confirmPassword ? 'reset-confirm-password-error' : undefined}
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    setErrors(current => ({ ...current, confirmPassword: '' }));
                  }}
                  placeholder={passwordsLocked ? 'Verify your code to unlock' : 'Confirm your new password'}
                />
                <button type="button" className="input-action-icon" disabled={busy} aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'} aria-pressed={showConfirmPassword} onClick={() => setShowConfirmPassword(!showConfirmPassword)}>
                  {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {errors.confirmPassword && <p id="reset-confirm-password-error" className="auth-field-error" role="alert">{errors.confirmPassword}</p>}
            </div>
            </fieldset>
            <button type="submit" className="btn-warp-create" disabled={passwordsLocked}>
              <span>{loading ? 'Resetting password…' : 'Reset New Password'}</span><ArrowRight size={18} aria-hidden="true" />
            </button>
          </form>
        </>
      )}
    </PasswordRecoveryShell>
  );
}
