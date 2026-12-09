import React, { useState, useEffect, useRef, useCallback } from 'react';
import jsQR from 'jsqr';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { parseLinkCodeFromQrPayload } from '../services/chatTheme.service';
import {
  MessageSquare,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Laptop,
  RefreshCw,
  QrCode,
  Camera,
  X,
} from 'lucide-react';

export const LoginPage = ({ onSwitchToSignup }) => {
  const { login, linkDevice } = useAuth();

  // Mode: 'login' | 'forgot-request' | 'forgot-reset'
  const [view, setView] = useState('login');

  // Login form state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Forgot password form state
  const [forgotEmail, setForgotEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [linkCode, setLinkCode] = useState('');
  const [isScanningQr, setIsScanningQr] = useState(false);
  const [qrScanError, setQrScanError] = useState('');
  const qrVideoRef = useRef(null);
  const qrCanvasRef = useRef(null);
  const qrStreamRef = useRef(null);
  const qrScanIntervalRef = useRef(null);
  const hasAutoLinkedRef = useRef(false);

  const stopQrScanner = useCallback(() => {
    if (qrScanIntervalRef.current) {
      clearInterval(qrScanIntervalRef.current);
      qrScanIntervalRef.current = null;
    }
    if (qrStreamRef.current) {
      qrStreamRef.current.getTracks().forEach((track) => track.stop());
      qrStreamRef.current = null;
    }
    if (qrVideoRef.current) {
      qrVideoRef.current.srcObject = null;
    }
    setIsScanningQr(false);
  }, []);

  const submitLinkCode = useCallback(async (rawCode) => {
    const cleaned = parseLinkCodeFromQrPayload(rawCode) || String(rawCode || '').trim().toUpperCase();
    if (!cleaned) {
      setError('Enter the linking code shown on your other device.');
      return;
    }
    setError('');
    setLinkCode(cleaned);
    try {
      setLoading(true);
      await linkDevice(cleaned);
    } catch (err) {
      setError(err.message || 'Could not link this device.');
    } finally {
      setLoading(false);
    }
  }, [linkDevice]);

  // Auto-link when opened via a scanned QR URL (?linkCode=ABCD-EFGH)
  useEffect(() => {
    if (hasAutoLinkedRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const paramCode = params.get('linkCode') || params.get('code');
    if (!paramCode) return;
    const parsed = parseLinkCodeFromQrPayload(paramCode);
    if (!parsed) return;

    hasAutoLinkedRef.current = true;
    setView('link-device');
    setLinkCode(parsed);
    try {
      window.history.replaceState({}, '', window.location.pathname);
    } catch {
      // Ignore history errors in restricted WebViews
    }
    submitLinkCode(parsed);
  }, [submitLinkCode]);

  // Stop camera whenever leaving link-device view or unmounting
  useEffect(() => {
    if (view !== 'link-device') {
      stopQrScanner();
    }
    return () => stopQrScanner();
  }, [view, stopQrScanner]);

  const startQrScanner = async () => {
    setQrScanError('');
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setQrScanError('Camera access is not available on this device. Please type the linking code below.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      qrStreamRef.current = stream;
      setIsScanningQr(true);

      setTimeout(() => {
        const video = qrVideoRef.current;
        if (!video || !qrStreamRef.current) return;
        video.srcObject = qrStreamRef.current;
        video.play().catch(() => {});

        qrScanIntervalRef.current = setInterval(() => {
          if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
          const canvas = qrCanvasRef.current;
          if (!canvas) return;
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const qrResult = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: 'dontInvert',
          });
          if (qrResult?.data) {
            const parsedCode = parseLinkCodeFromQrPayload(qrResult.data);
            if (parsedCode) {
              stopQrScanner();
              submitLinkCode(parsedCode);
            }
          }
        }, 250);
      }, 60);
    } catch (err) {
      stopQrScanner();
      setQrScanError(
        err?.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access or enter the linking code manually.'
          : 'Unable to open camera for QR scanning. Enter the linking code manually below.'
      );
    }
  };

  // Countdown timer for resend OTP
  useEffect(() => {
    let timer;
    if (resendCooldown > 0) {
      timer = setInterval(() => {
        setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // Handle standard Login
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!identifier.trim() || !password) {
      setError('Please provide your email, username, or phone number and password.');
      return;
    }

    try {
      setLoading(true);
      await login(identifier, password);
    } catch (err) {
      setError(err.message || 'Failed to sign in. Please verify your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleLinkDeviceSubmit = async (e) => {
    e.preventDefault();
    await submitLinkCode(linkCode);
  };

  // Handle Forgot Password - Request OTP Email
  const handleForgotRequestSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const trimmedEmail = forgotEmail.trim().toLowerCase();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }

    // Email validation rule: starts with letters and valid email format
    const emailRegex = /^[a-zA-Z][a-zA-Z0-9._%+-]*@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(trimmedEmail)) {
      setError('Email must start with a letter and follow a valid email format (e.g. user@example.com).');
      return;
    }

    try {
      setLoading(true);
      const res = await api.forgotPassword(trimmedEmail);
      if (res.success) {
        // NOTE: The OTP is intentionally NEVER shown in the panel.
        // It is sent only to the user's email address.
        setView('forgot-reset');
        setResendCooldown(60);
      }
    } catch (err) {
      setError(err.message || 'Failed to send verification code. Please check your email and try again.');
    } finally {
      setLoading(false);
    }
  };

  // Handle Resend OTP
  const handleResendOtp = async () => {
    if (resendCooldown > 0 || resending) return;
    setError('');

    try {
      setResending(true);
      const res = await api.forgotPassword(forgotEmail.trim().toLowerCase());
      if (res.success) {
        setResendCooldown(60);
      }
    } catch (err) {
      setError(err.message || 'Failed to resend verification code. Please try again.');
    } finally {
      setResending(false);
    }
  };

  // Handle Reset Password with OTP
  const handleResetSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const cleanOtp = otp.trim();
    if (!cleanOtp || cleanOtp.length !== 6) {
      setError('Please enter the complete 6-digit OTP code sent to your email.');
      return;
    }

    if (!newPassword) {
      setError('Please enter a new password.');
      return;
    }

    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('New passwords do not match. Please re-type them.');
      return;
    }

    try {
      setLoading(true);
      const res = await api.resetPassword({
        email: forgotEmail.trim().toLowerCase(),
        otp: cleanOtp,
        newPassword,
      });

      if (res.success) {
        setSuccess('Password reset successfully! Please sign in with your new password.');
        setIdentifier(forgotEmail);
        setPassword('');
        setOtp('');
        setNewPassword('');
        setConfirmPassword('');
        setView('login');
      }
    } catch (err) {
      setError(err.message || 'Failed to reset password. Please verify the OTP code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page-wrapper">
      <div className="auth-card">
        {/* Brand Header */}
        <div className="auth-brand">
          <div className="brand-icon-box">
            <MessageSquare size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.4rem', fontWeight: 800, letterSpacing: '-0.03em' }}>
              Conversa
            </h1>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>online chatting application</p>
          </div>
        </div>

        {/* Global Error Alert */}
        {error && (
          <div className="alert-box alert-error">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {/* Global Success Alert */}
        {success && (
          <div className="alert-box alert-success">
            <CheckCircle2 size={18} />
            <span>{success}</span>
          </div>
        )}

        {/* VIEW 1: LOGIN */}
        {view === 'login' && (
          <>
            <h2 className="auth-title">Welcome back</h2>
            <p className="auth-subtitle">Sign in to your account to continue chatting</p>

            <form onSubmit={handleLoginSubmit}>
              <div className="form-group">
                <label className="form-label" htmlFor="login-identifier">
                  Email, Username, or Phone Number
                </label>
                <div className="input-container">
                  <Mail className="input-icon" size={18} />
                  <input
                    id="login-identifier"
                    type="text"
                    className="text-input"
                    placeholder="e.g. imran@example.com, imranr, or +977 9812345678"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    autoComplete="username"
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label" htmlFor="login-password">
                    Password
                  </label>
                  <button
                    type="button"
                    className="auth-link"
                    style={{
                      background: 'none',
                      border: 'none',
                      font: 'inherit',
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      padding: 0,
                    }}
                    onClick={() => {
                      setError('');
                      setSuccess('');
                      if (identifier.includes('@')) {
                        setForgotEmail(identifier);
                      }
                      setView('forgot-request');
                    }}
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="input-container">
                  <Lock className="input-icon" size={18} />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    className="text-input"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowPassword(!showPassword)}
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? (
                  <span>Authenticating...</span>
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>

            <div className="auth-footer">
              Don't have an account yet?
              <button
                type="button"
                className="auth-link"
                onClick={onSwitchToSignup}
                style={{ background: 'none', border: 'none', font: 'inherit' }}
              >
                Create account
              </button>
            </div>
            <button type="button" className="link-device-auth-btn" onClick={() => { setError(''); setView('link-device'); }}>
              <Laptop size={16} /> Link this laptop, desktop, or phone
            </button>
          </>
        )}

        {view === 'link-device' && (
          <>
            <button type="button" className="auth-back-btn" onClick={() => { stopQrScanner(); setError(''); setQrScanError(''); setView('login'); }}><ArrowLeft size={16} /><span>Back to sign in</span></button>
            <h2 className="auth-title">Link this device</h2>
            <p className="auth-subtitle">On a signed-in device, open Menu → Linked devices, then scan the QR code or enter the code below.</p>
            <div className="qr-scanner-section">
              {!isScanningQr ? (
                <button
                  type="button"
                  className="qr-scan-toggle-btn"
                  onClick={startQrScanner}
                  disabled={loading}
                >
                  <QrCode size={17} />
                  <span>Scan QR code with camera</span>
                </button>
              ) : (
                <div className="qr-scanner-panel">
                  <div className="qr-scanner-header">
                    <span><Camera size={14} /> Point camera at the QR code</span>
                    <button type="button" className="qr-scanner-close-btn" onClick={stopQrScanner} aria-label="Stop QR scanner">
                      <X size={15} />
                    </button>
                  </div>
                  <div className="qr-scanner-viewport">
                    <video ref={qrVideoRef} playsInline muted className="qr-scanner-video" />
                    <div className="qr-scanner-frame" aria-hidden="true" />
                  </div>
                  <canvas ref={qrCanvasRef} style={{ display: 'none' }} />
                </div>
              )}
              {qrScanError && <p className="qr-scanner-error" role="alert">{qrScanError}</p>}
            </div>
            <div className="qr-link-divider"><span>or enter code manually</span></div>
            <form onSubmit={handleLinkDeviceSubmit}>
              <div className="form-group">
                <label className="form-label" htmlFor="link-device-code">Linking code</label>
                <div className="input-container"><KeyRound className="input-icon" size={18} /><input id="link-device-code" className="text-input" placeholder="ABCD-EFGH" value={linkCode} onChange={(e) => setLinkCode(e.target.value.toUpperCase())} autoCapitalize="characters" required /></div>
              </div>
              <button type="submit" className="btn-primary" disabled={loading}>{loading ? 'Linking…' : 'Link device'}</button>
            </form>
          </>
        )}

        {/* VIEW 2: FORGOT PASSWORD - REQUEST OTP */}
        {view === 'forgot-request' && (
          <>
            <button
              type="button"
              className="auth-back-btn"
              onClick={() => {
                setError('');
                setView('login');
              }}
            >
              <ArrowLeft size={16} />
              <span>Back to sign in</span>
            </button>

            <h2 className="auth-title">Forgot Password?</h2>
            <p className="auth-subtitle">
              Enter your registered email address. We will send a 6-digit OTP verification code to your email.
            </p>

            <form onSubmit={handleForgotRequestSubmit}>
              <div className="form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label" htmlFor="forgot-email">
                    Registered Email Address
                  </label>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    Must start with a letter
                  </span>
                </div>
                <div className="input-container">
                  <Mail className="input-icon" size={18} />
                  <input
                    id="forgot-email"
                    type="email"
                    className="text-input"
                    placeholder="e.g. user@example.com"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    autoComplete="email"
                    required
                  />
                </div>
              </div>

              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? (
                  <span>Sending Verification Code...</span>
                ) : (
                  <>
                    <span>Send Verification OTP</span>
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>

            <div className="auth-footer">
              Remember your credentials?
              <button
                type="button"
                className="auth-link"
                onClick={() => {
                  setError('');
                  setView('login');
                }}
                style={{ background: 'none', border: 'none', font: 'inherit' }}
              >
                Sign in
              </button>
            </div>
          </>
        )}

        {/* VIEW 3: RESET PASSWORD - ENTER OTP & NEW PASSWORD */}
        {view === 'forgot-reset' && (
          <>
            <button
              type="button"
              className="auth-back-btn"
              onClick={() => {
                setError('');
                setView('forgot-request');
              }}
            >
              <ArrowLeft size={16} />
              <span>Change email</span>
            </button>

            <h2 className="auth-title">Reset Password</h2>
            <p className="auth-subtitle">
              Enter the 6-digit verification code sent to your email and create a new password.
            </p>

            {/* Email notification box - OTP is NOT displayed on panel, explicitly pointing user to their inbox */}
            <div className="alert-box alert-success" style={{ marginBottom: '1.25rem' }}>
              <Mail size={18} />
              <div style={{ fontSize: '0.85rem' }}>
                OTP sent to <strong>{forgotEmail}</strong>. Please check your email inbox and spam folder.
              </div>
            </div>

            <form onSubmit={handleResetSubmit}>
              <div className="form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label" htmlFor="reset-otp">
                    6-Digit Verification Code (OTP)
                  </label>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    Check your email inbox
                  </span>
                </div>
                <div className="input-container">
                  <KeyRound className="input-icon" size={18} />
                  <input
                    id="reset-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    className="text-input otp-input"
                    placeholder="------"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    autoComplete="one-time-code"
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="reset-new-password">
                  New Password (min. 6 characters)
                </label>
                <div className="input-container">
                  <Lock className="input-icon" size={18} />
                  <input
                    id="reset-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    className="text-input"
                    placeholder="Enter new password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={6}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    title={showNewPassword ? 'Hide password' : 'Show password'}
                  >
                    {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="reset-confirm-password">
                  Confirm New Password
                </label>
                <div className="input-container">
                  <Lock className="input-icon" size={18} />
                  <input
                    id="reset-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    className="text-input"
                    placeholder="Re-type new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={6}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    title={showConfirmPassword ? 'Hide password' : 'Show password'}
                  >
                    {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <button type="submit" className="btn-primary" disabled={loading} style={{ marginTop: '1.25rem' }}>
                {loading ? (
                  <span>Resetting Password...</span>
                ) : (
                  <>
                    <span>Confirm & Reset Password</span>
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>

            <div style={{ display: 'flex', justifyContent: 'center', marginTop: '1.25rem' }}>
              <button
                type="button"
                className="demo-pill"
                disabled={resendCooldown > 0 || resending}
                onClick={handleResendOtp}
                style={{
                  cursor: resendCooldown > 0 || resending ? 'not-allowed' : 'pointer',
                  opacity: resendCooldown > 0 ? 0.7 : 1,
                }}
              >
                <RefreshCw size={14} className={resending ? 'spin' : ''} />
                <span>
                  {resending
                    ? 'Resending OTP...'
                    : resendCooldown > 0
                      ? `Resend OTP in ${resendCooldown}s`
                      : 'Resend OTP to Email'}
                </span>
              </button>
            </div>

            <div className="auth-footer">
              <button
                type="button"
                className="auth-link"
                onClick={() => {
                  setError('');
                  setView('login');
                }}
                style={{ background: 'none', border: 'none', font: 'inherit' }}
              >
                Return to Sign in
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
