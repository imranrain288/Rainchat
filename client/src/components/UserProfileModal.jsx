import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { X, Save, RefreshCw, CheckCircle2, Trash2, AlertCircle } from 'lucide-react';
import { isValidPhone, normalizePhone } from '../services/contacts.service';

const PRESET_AVATARS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=150&auto=format&fit=crop&q=80',
];

export const UserProfileModal = ({ isOpen, onClose }) => {
  const { user, updateProfile, deleteAccount } = useAuth();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [avatar, setAvatar] = useState(user?.avatar || '');
  const [displayPreference, setDisplayPreference] = useState(
    user?.displayPreference || 'original'
  );
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [profileError, setProfileError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (isOpen && user) {
      setFullName(user.fullName || '');
      setPhone(user.phone || '');
      setAvatar(user.avatar || '');
      setDisplayPreference(user.displayPreference || 'original');
      setProfileError('');
      setSuccessMsg('');
    }
  }, [isOpen, user?.fullName, user?.phone, user?.avatar, user?.displayPreference]);

  if (!isOpen || !user) return null;

  const handlePreferenceClick = async (nextPref) => {
    setDisplayPreference(nextPref);
    try {
      await updateProfile({ displayPreference: nextPref });
    } catch (err) {
      console.warn('Preference switch sync warning:', err);
    }
  };

  const handleRandomize = () => {
    const seed = Math.random().toString(36).substring(7);
    setAvatar(`https://api.dicebear.com/7.x/notionists/svg?seed=${seed}&backgroundColor=b6e3f4,c0aede,ffd5dc`);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setProfileError('');
    setSuccessMsg('');

    const trimmedName = fullName.trim();
    if (!trimmedName) {
      setProfileError('Full name cannot be empty.');
      return;
    }

    if (!/^[a-zA-Z]+(?:\s+[a-zA-Z]+)*$/.test(trimmedName)) {
      setProfileError('Full name must contain only letters.');
      return;
    }

    const trimmedPhone = phone.trim();
    if (trimmedPhone && !isValidPhone(trimmedPhone)) {
      setProfileError('Phone number must contain between 7 and 15 digits.');
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        fullName: trimmedName,
        phone: trimmedPhone ? normalizePhone(trimmedPhone) : '',
        avatar,
        displayPreference,
      });
      setSuccessMsg('Profile updated successfully!');
      setTimeout(() => {
        setSuccessMsg('');
        onClose();
      }, 1000);
    } catch (err) {
      setProfileError(err.message || 'Failed to update profile.');
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleting) return;
    setDeleteError('');
    setDeleting(true);
    try {
      await deleteAccount();
      onClose();
    } catch (err) {
      setDeleteError(err.message || 'Could not delete the account.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card profile-settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Profile Settings</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close profile settings">
            <X size={18} />
          </button>
        </div>

        {successMsg && (
          <div className="alert-box alert-success">
            <CheckCircle2 size={16} />
            <span>{successMsg}</span>
          </div>
        )}

        {profileError && (
          <div className="alert-box alert-error">
            <AlertCircle size={16} />
            <span>{profileError}</span>
          </div>
        )}

        <form className="profile-settings-form" onSubmit={handleSubmit}>
          {/* Avatar Preview */}
          <div className="profile-avatar-section">
            <div className="avatar-wrapper profile-avatar-preview">
              <img src={avatar} alt={fullName} className="avatar-img" />
            </div>
            <button type="button" className="demo-pill" onClick={handleRandomize}>
              <RefreshCw size={13} />
              <span>Random Avatar</span>
            </button>
          </div>

          <div className="form-group">
            <label className="form-label">Full Name</label>
            <input
              type="text"
              className="text-input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">Username (Immutable)</label>
            <input
              type="text"
              className="text-input"
              style={{ opacity: 0.65 }}
              value={`@${user.username}`}
              disabled
            />
          </div>

          <div className="form-group">
            <label className="form-label">Email (Immutable)</label>
            <input
              type="text"
              className="text-input"
              style={{ opacity: 0.65 }}
              value={user.email || ''}
              disabled
            />
          </div>

          <div className="form-group">
            <label className="form-label">Phone</label>
            <input
              type="tel"
              className="text-input"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              maxLength={24}
              placeholder="Add your phone number"
            />
          </div>

          <div className="form-group">
            <label className="form-label">Message Display & Translation</label>
            <div className="script-preference-group" role="radiogroup" aria-label="Message Display Script and Translation">
              {[
                { value: 'original', label: 'Original', hint: 'As typed' },
                { value: 'devanagari', label: 'Devanagari (देवनागरी)', hint: 'kal xa → कल छ' },
                { value: 'roman', label: 'Roman (ABC)', hint: 'भोलि छ → bholi xa' },
                { value: 'english', label: 'English (Translate)', hint: 'Nepali/Hindi → English' },
                { value: 'nepali', label: 'Nepali (नेपाली अनुवाद)', hint: 'English/Hindi → नेपाली' },
                { value: 'hindi', label: 'Hindi (हिन्दी अनुवाद)', hint: 'English/Nepali → हिन्दी' },
              ].map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={displayPreference === option.value}
                  className={`script-pref-option ${displayPreference === option.value ? 'active' : ''}`}
                  onClick={() => handlePreferenceClick(option.value)}
                >
                  <strong>{option.label}</strong>
                  <span>{option.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <button type="submit" className="btn-primary" disabled={saving}>
            <Save size={16} />
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </form>

        <section className="account-danger-zone">
          <button
            type="button"
            className="account-delete-button"
            onClick={handleDeleteAccount}
            disabled={saving || deleting}
          >
            <Trash2 size={15} />
            <span>{deleting ? 'Deleting account...' : 'Delete account'}</span>
          </button>
          {deleteError && (
            <div className="alert-box alert-error" role="alert" style={{ marginTop: '0.6rem' }}>
              <AlertCircle size={16} />
              <span>{deleteError}</span>
            </div>
          )}
        </section>
      </div>
    </div>
  )
};
