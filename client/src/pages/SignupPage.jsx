import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { MessageSquare, User, AtSign, Mail, Phone, Lock, Eye, EyeOff, ArrowRight, AlertCircle, RefreshCw } from 'lucide-react';
import { isValidPhone, normalizePhone } from '../services/contacts.service';

const PRESET_AVATARS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=150&auto=format&fit=crop&q=80',
];

export const SignupPage = ({ onSwitchToLogin }) => {
  const { signup } = useAuth();
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState(PRESET_AVATARS[0]);
  const [bio, setBio] = useState('Hey there! I am using Conversa.');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleRandomizeAvatar = () => {
    const randomSeed = Math.random().toString(36).substring(7);
    setSelectedAvatar(`https://api.dicebear.com/7.x/notionists/svg?seed=${randomSeed}&backgroundColor=b6e3f4,c0aede,d1d4f9,ffd5dc,ffdfbf`);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const trimmedFullName = fullName.trim();
    const trimmedUsername = username.trim().toLowerCase();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPhone = phone.trim();

    if (!trimmedFullName || !trimmedUsername || !trimmedEmail || !trimmedPhone || !password) {
      setError('Please fill in all mandatory fields.');
      return;
    }

    // 1. Name validation: all are letters
    const nameRegex = /^[a-zA-Z]+(?:\s+[a-zA-Z]+)*$/;
    if (!nameRegex.test(trimmedFullName)) {
      setError('Full name must contain only letters.');
      return;
    }

    // 2. Username validation: all are letters and no white space
    const usernameRegex = /^[a-zA-Z]+$/;
    if (!usernameRegex.test(trimmedUsername)) {
      setError('Username must contain only letters and no white space or numbers.');
      return;
    }

    if (trimmedUsername.length < 3) {
      setError('Username must be at least 3 characters long.');
      return;
    }

    // 3. Email validation: start with letters and email valid format rule
    const emailRegex = /^[a-zA-Z][a-zA-Z0-9._%+-]*@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(trimmedEmail)) {
      setError('Email must start with a letter and follow a valid email format (e.g. user@example.com).');
      return;
    }

    // 4. Phone number validation (7-15 digits)
    if (!isValidPhone(trimmedPhone)) {
      setError('Please enter a valid phone number (7 to 15 digits, e.g. +977 9812345678).');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    try {
      setLoading(true);
      await signup({
        fullName: trimmedFullName,
        username: trimmedUsername,
        email: trimmedEmail,
        phone: normalizePhone(trimmedPhone),
        password,
        avatar: selectedAvatar,
        bio,
      });
    } catch (err) {
      setError(err.message || 'Signup failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page-wrapper">
      <div className="auth-card auth-card-signup">
        <div className="signup-top-row">
          <div className="auth-brand signup-brand">
            <div className="brand-icon-box">
              <MessageSquare size={20} />
            </div>
            <div>
              <h1 className="signup-brand-name">Conversa</h1>
              <p className="signup-brand-sub">Create your account</p>
            </div>
          </div>

          {/* Compact Inline Avatar Picker */}
          <div className="signup-avatar-inline">
            <div className="avatar-wrapper signup-avatar-thumb">
              <img src={selectedAvatar} alt="Selected profile" className="avatar-img" />
            </div>
            <button
              type="button"
              className="signup-avatar-icon-btn"
              onClick={handleRandomizeAvatar}
              title="Change avatar"
              aria-label="Change avatar"
            >
              <RefreshCw size={15} />
            </button>
          </div>
        </div>

        {error && (
          <div className="alert-box alert-error">
            <AlertCircle size={17} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="signup-form-grid">
            <div className="form-group">
              <label className="form-label" htmlFor="signup-fullname">
                Full Name
              </label>
              <div className="input-container">
                <User className="input-icon" size={16} />
                <input
                  id="signup-fullname"
                  type="text"
                  className="text-input"
                  placeholder="e.g. imran rain"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="signup-username">
                Username
              </label>
              <div className="input-container">
                <AtSign className="input-icon" size={16} />
                <input
                  id="signup-username"
                  type="text"
                  className="text-input"
                  placeholder="e.g. imranr"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                  autoComplete="username"
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="signup-email">
                Email Address
              </label>
              <div className="input-container">
                <Mail className="input-icon" size={16} />
                <input
                  id="signup-email"
                  type="email"
                  className="text-input"
                  placeholder="e.g. imran@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="signup-phone">
                Phone Number
              </label>
              <div className="input-container">
                <Phone className="input-icon" size={16} />
                <input
                  id="signup-phone"
                  type="tel"
                  className="text-input"
                  placeholder="e.g. +977 9812345678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  autoComplete="tel"
                  required
                />
              </div>
            </div>

            <div className="form-group signup-field-full">
              <label className="form-label" htmlFor="signup-password">
                Password (min. 6 characters)
              </label>
              <div className="input-container">
                <Lock className="input-icon" size={16} />
                <input
                  id="signup-password"
                  type={showPassword ? 'text' : 'password'}
                  className="text-input"
                  placeholder="Create a secure password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  minLength={6}
                  required
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword(!showPassword)}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>
          </div>

          <button type="submit" className="btn-primary signup-submit-btn" disabled={loading}>
            {loading ? (
              <span>Creating your profile...</span>
            ) : (
              <>
                <span>Complete Registration</span>
                <ArrowRight size={17} />
              </>
            )}
          </button>
        </form>

        <div className="auth-footer">
          Already Account registered?
          <button
            type="button"
            className="auth-link"
            onClick={onSwitchToLogin}
            style={{ background: 'none', border: 'none', font: 'inherit' }}
          >
            Sign in
          </button>
        </div>
      </div>
    </div>
  );
};
