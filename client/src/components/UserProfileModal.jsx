import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { X, Save, RefreshCw, CheckCircle2, Trash2, AlertCircle, Upload, Camera } from 'lucide-react';
import { isValidPhone, normalizePhone } from '../services/contacts.service';

const MAX_AVATAR_FILE_BYTES = 8 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];

const resizeAvatarToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const size = 320;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not process this image.'));
        return;
      }

      // Center square crop so circular avatars never stretch
      const minDim = Math.min(img.width, img.height);
      const sx = Math.floor((img.width - minDim) / 2);
      const sy = Math.floor((img.height - minDim) / 2);
      ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);

      const outputMime = file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
      resolve(canvas.toDataURL(outputMime, 0.85));
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read the selected image file.'));
    };

    img.src = objectUrl;
  });

export const UserProfileModal = ({ isOpen, onClose }) => {
  const { user, updateProfile, deleteAccount } = useAuth();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [avatar, setAvatar] = useState(user?.avatar || '');
  const [displayPreference, setDisplayPreference] = useState(
    user?.displayPreference || 'original'
  );
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [profileError, setProfileError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const avatarFileInputRef = useRef(null);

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
    setProfileError('');
    const seed = Math.random().toString(36).substring(7);
    setAvatar(`https://api.dicebear.com/7.x/notionists/svg?seed=${seed}&backgroundColor=b6e3f4,c0aede,ffd5dc`);
  };

  const handleAvatarFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setProfileError('');
    if (!file) return;

    const mime = (file.type || '').toLowerCase();
    if (!ALLOWED_AVATAR_TYPES.includes(mime)) {
      setProfileError('Please choose a JPG, PNG, GIF, or WebP image.');
      return;
    }

    if (file.size > MAX_AVATAR_FILE_BYTES) {
      setProfileError('Profile photo must be 8 MB or smaller.');
      return;
    }

    try {
      setUploadingPhoto(true);
      const dataUrl = await resizeAvatarToDataUrl(file);
      setAvatar(dataUrl);
    } catch (err) {
      setProfileError(err.message || 'Could not load that image.');
    } finally {
      setUploadingPhoto(false);
    }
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
          {/* Avatar Preview & Device Upload */}
          <div className="profile-avatar-section">
            <input
              ref={avatarFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              onChange={handleAvatarFileChange}
              hidden
            />
            <button
              type="button"
              className="profile-avatar-upload-trigger"
              onClick={() => avatarFileInputRef.current?.click()}
              disabled={uploadingPhoto || saving}
              title="Upload profile picture from device"
              aria-label="Upload profile picture from device"
            >
              <div className="avatar-wrapper profile-avatar-preview">
                <img src={avatar} alt={fullName} className="avatar-img" />
              </div>
              <span className="profile-avatar-camera-badge" aria-hidden="true">
                <Camera size={12} />
              </span>
            </button>
            <div className="profile-avatar-actions">
              <button
                type="button"
                className="demo-pill"
                onClick={() => avatarFileInputRef.current?.click()}
                disabled={uploadingPhoto || saving}
              >
                <Upload size={13} />
                <span>{uploadingPhoto ? 'Loading...' : 'Upload Photo'}</span>
              </button>
              <button
                type="button"
                className="demo-pill"
                onClick={handleRandomize}
                disabled={uploadingPhoto || saving}
              >
                <RefreshCw size={13} />
                <span>Random Avatar</span>
              </button>
            </div>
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
