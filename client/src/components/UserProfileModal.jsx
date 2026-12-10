import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  X,
  Save,
  RefreshCw,
  CheckCircle2,
  Trash2,
  AlertCircle,
  Upload,
  Camera,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Check,
} from 'lucide-react';
import { isValidPhone, normalizePhone } from '../services/contacts.service';

const MAX_AVATAR_FILE_BYTES = 8 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];
const CROP_VIEWPORT_SIZE = 220;
const EXPORT_AVATAR_SIZE = 320;

const renderCroppedAvatarDataUrl = (imgEl, { zoom, offsetX, offsetY, rotation, mimeType }) => {
  const canvas = document.createElement('canvas');
  canvas.width = EXPORT_AVATAR_SIZE;
  canvas.height = EXPORT_AVATAR_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not process this image.');

  const natW = imgEl.naturalWidth || imgEl.width;
  const natH = imgEl.naturalHeight || imgEl.height;
  const isRotatedOdd = Math.abs(rotation % 180) === 90;
  const effectiveW = isRotatedOdd ? natH : natW;
  const effectiveH = isRotatedOdd ? natW : natH;

  // Base scale covers the circular viewport completely at zoom = 1
  const baseScale = Math.max(CROP_VIEWPORT_SIZE / effectiveW, CROP_VIEWPORT_SIZE / effectiveH);
  const ratio = EXPORT_AVATAR_SIZE / CROP_VIEWPORT_SIZE;

  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, EXPORT_AVATAR_SIZE, EXPORT_AVATAR_SIZE);

  ctx.translate(
    EXPORT_AVATAR_SIZE / 2 + offsetX * ratio,
    EXPORT_AVATAR_SIZE / 2 + offsetY * ratio
  );
  ctx.rotate((rotation * Math.PI) / 180);
  const drawScale = baseScale * zoom * ratio;
  ctx.drawImage(
    imgEl,
    (-natW * drawScale) / 2,
    (-natH * drawScale) / 2,
    natW * drawScale,
    natH * drawScale
  );
  ctx.restore();

  const outMime = mimeType === 'image/webp' ? 'image/webp' : 'image/jpeg';
  return canvas.toDataURL(outMime, 0.86);
};

export const UserProfileModal = ({ isOpen, onClose }) => {
  const { user, updateProfile, deleteAccount } = useAuth();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [username, setUsername] = useState(user?.username || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatar, setAvatar] = useState(user?.avatar || '');
  const [displayPreference, setDisplayPreference] = useState(
    user?.displayPreference || 'original'
  );
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [profileError, setProfileError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Interactive avatar resize/crop state before applying
  const [pendingPhotoUrl, setPendingPhotoUrl] = useState('');
  const [pendingPhotoMime, setPendingPhotoMime] = useState('image/jpeg');
  const [photoDims, setPhotoDims] = useState({ width: 0, height: 0 });
  const [cropZoom, setCropZoom] = useState(1);
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 });
  const [cropRotation, setCropRotation] = useState(0);
  const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);

  const avatarFileInputRef = useRef(null);
  const cropImgRef = useRef(null);
  const dragStartRef = useRef({ pointerX: 0, pointerY: 0, originX: 0, originY: 0 });

  const closeCropper = () => {
    if (pendingPhotoUrl && pendingPhotoUrl.startsWith('blob:')) {
      URL.revokeObjectURL(pendingPhotoUrl);
    }
    setPendingPhotoUrl('');
    setPhotoDims({ width: 0, height: 0 });
    setCropZoom(1);
    setCropOffset({ x: 0, y: 0 });
    setCropRotation(0);
    setIsDraggingPhoto(false);
  };

  useEffect(() => {
    if (isOpen && user) {
      setFullName(user.fullName || '');
      setUsername(user.username || '');
      setEmail(user.email || '');
      setPhone(user.phone || '');
      setBio(user.bio || '');
      setAvatar(user.avatar || '');
      setDisplayPreference(user.displayPreference || 'original');
      setProfileError('');
      setSuccessMsg('');
      closeCropper();
    } else if (!isOpen) {
      closeCropper();
    }
  }, [isOpen, user?.fullName, user?.username, user?.email, user?.phone, user?.bio, user?.avatar, user?.displayPreference]);

  if (!isOpen || !user) return null;

  const clampOffset = (nextX, nextY, zoomVal = cropZoom, rotVal = cropRotation, dims = photoDims) => {
    if (!dims.width || !dims.height) return { x: 0, y: 0 };
    const isRotatedOdd = Math.abs(rotVal % 180) === 90;
    const effW = isRotatedOdd ? dims.height : dims.width;
    const effH = isRotatedOdd ? dims.width : dims.height;
    const baseScale = Math.max(CROP_VIEWPORT_SIZE / effW, CROP_VIEWPORT_SIZE / effH);
    const drawnW = effW * baseScale * zoomVal;
    const drawnH = effH * baseScale * zoomVal;
    const maxX = Math.max(0, (drawnW - CROP_VIEWPORT_SIZE) / 2);
    const maxY = Math.max(0, (drawnH - CROP_VIEWPORT_SIZE) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, nextX)),
      y: Math.min(maxY, Math.max(-maxY, nextY)),
    };
  };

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
    closeCropper();
    const seed = Math.random().toString(36).substring(7);
    setAvatar(`https://api.dicebear.com/7.x/notionists/svg?seed=${seed}&backgroundColor=b6e3f4,c0aede,ffd5dc`);
  };

  const handleAvatarFileChange = (event) => {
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

    closeCropper();
    const objectUrl = URL.createObjectURL(file);
    setPendingPhotoMime(mime);
    setPendingPhotoUrl(objectUrl);
  };

  const handleCropImageLoad = (e) => {
    const { naturalWidth, naturalHeight } = e.currentTarget;
    setPhotoDims({ width: naturalWidth, height: naturalHeight });
    setCropZoom(1);
    setCropOffset({ x: 0, y: 0 });
    setCropRotation(0);
  };

  const handleZoomChange = (nextZoomRaw) => {
    const nextZoom = Math.min(3, Math.max(1, Number(nextZoomRaw) || 1));
    setCropZoom(nextZoom);
    setCropOffset((prev) => clampOffset(prev.x, prev.y, nextZoom, cropRotation));
  };

  const handleRotatePhoto = () => {
    const nextRot = (cropRotation + 90) % 360;
    setCropRotation(nextRot);
    setCropOffset((prev) => clampOffset(prev.x, prev.y, cropZoom, nextRot));
  };

  const handleCropPointerDown = (e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setIsDraggingPhoto(true);
    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      originX: cropOffset.x,
      originY: cropOffset.y,
    };
  };

  const handleCropPointerMove = (e) => {
    if (!isDraggingPhoto) return;
    const dx = e.clientX - dragStartRef.current.pointerX;
    const dy = e.clientY - dragStartRef.current.pointerY;
    setCropOffset(
      clampOffset(
        dragStartRef.current.originX + dx,
        dragStartRef.current.originY + dy
      )
    );
  };

  const handleCropPointerUp = (e) => {
    if (!isDraggingPhoto) return;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    setIsDraggingPhoto(false);
  };

  const handleApplyCroppedPhoto = () => {
    if (!cropImgRef.current) return;
    try {
      const dataUrl = renderCroppedAvatarDataUrl(cropImgRef.current, {
        zoom: cropZoom,
        offsetX: cropOffset.x,
        offsetY: cropOffset.y,
        rotation: cropRotation,
        mimeType: pendingPhotoMime,
      });
      setAvatar(dataUrl);
      closeCropper();
    } catch (err) {
      setProfileError(err.message || 'Could not resize the selected photo.');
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

    const cleanedUsername = username.trim().replace(/^@+/, '').toLowerCase();
    if (cleanedUsername.length < 3 || !/^[a-zA-Z]+$/.test(cleanedUsername)) {
      setProfileError('Username must be at least 3 letters with no spaces or numbers.');
      return;
    }

    const cleanedEmail = email.trim().toLowerCase();
    if (!/^[a-zA-Z][a-zA-Z0-9._%+-]*@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(cleanedEmail)) {
      setProfileError('Please enter a valid email address.');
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
        username: cleanedUsername,
        email: cleanedEmail,
        phone: trimmedPhone ? normalizePhone(trimmedPhone) : '',
        bio: bio.trim().slice(0, 120),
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

  // Compute live preview CSS sizing so crop stage matches exported canvas 1:1
  const isRotatedOdd = Math.abs(cropRotation % 180) === 90;
  const effW = isRotatedOdd ? photoDims.height : photoDims.width;
  const effH = isRotatedOdd ? photoDims.width : photoDims.height;
  const baseCoverScale =
    effW && effH ? Math.max(CROP_VIEWPORT_SIZE / effW, CROP_VIEWPORT_SIZE / effH) : 1;
  const previewImgWidth = photoDims.width ? photoDims.width * baseCoverScale : CROP_VIEWPORT_SIZE;
  const previewImgHeight = photoDims.height ? photoDims.height * baseCoverScale : CROP_VIEWPORT_SIZE;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card profile-settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">
            {pendingPhotoUrl ? 'Resize Profile Photo' : 'Profile Settings'}
          </h3>
          <button
            type="button"
            className="icon-btn"
            onClick={pendingPhotoUrl ? closeCropper : onClose}
            aria-label={pendingPhotoUrl ? 'Cancel photo resize' : 'Close profile settings'}
          >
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

        {pendingPhotoUrl ? (
          <div className="avatar-cropper-panel">
            <p className="avatar-cropper-hint">
              Drag to reposition and use the slider to resize your photo.
            </p>

            <div
              className={`avatar-crop-stage ${isDraggingPhoto ? 'dragging' : ''}`}
              style={{ width: CROP_VIEWPORT_SIZE, height: CROP_VIEWPORT_SIZE }}
              onPointerDown={handleCropPointerDown}
              onPointerMove={handleCropPointerMove}
              onPointerUp={handleCropPointerUp}
              onPointerCancel={handleCropPointerUp}
            >
              <img
                ref={cropImgRef}
                src={pendingPhotoUrl}
                alt="Resize preview"
                className="avatar-crop-image"
                draggable={false}
                onLoad={handleCropImageLoad}
                style={{
                  width: `${previewImgWidth}px`,
                  height: `${previewImgHeight}px`,
                  transform: `translate(calc(-50% + ${cropOffset.x}px), calc(-50% + ${cropOffset.y}px)) rotate(${cropRotation}deg) scale(${cropZoom})`,
                }}
              />
              <div className="avatar-crop-ring" aria-hidden="true" />
            </div>

            <div className="avatar-crop-controls">
              <button
                type="button"
                className="icon-btn"
                onClick={() => handleZoomChange(cropZoom - 0.15)}
                disabled={cropZoom <= 1}
                title="Zoom out"
                aria-label="Zoom out"
              >
                <ZoomOut size={16} />
              </button>
              <input
                type="range"
                className="avatar-zoom-slider"
                min="1"
                max="3"
                step="0.02"
                value={cropZoom}
                onChange={(e) => handleZoomChange(e.target.value)}
                aria-label="Resize zoom level"
              />
              <button
                type="button"
                className="icon-btn"
                onClick={() => handleZoomChange(cropZoom + 0.15)}
                disabled={cropZoom >= 3}
                title="Zoom in"
                aria-label="Zoom in"
              >
                <ZoomIn size={16} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={handleRotatePhoto}
                title="Rotate 90°"
                aria-label="Rotate photo 90 degrees"
              >
                <RotateCw size={16} />
              </button>
            </div>

            <div className="avatar-crop-actions">
              <button type="button" className="avatar-crop-cancel-btn" onClick={closeCropper}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary avatar-crop-apply-btn"
                onClick={handleApplyCroppedPhoto}
                disabled={!photoDims.width}
              >
                <Check size={16} />
                <span>Apply Photo</span>
              </button>
            </div>
          </div>
        ) : (
          <>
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
                  disabled={saving}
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
                    disabled={saving}
                  >
                    <Upload size={13} />
                    <span>Upload Photo</span>
                  </button>
                  <button
                    type="button"
                    className="demo-pill"
                    onClick={handleRandomize}
                    disabled={saving}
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
                <label className="form-label">Username</label>
                <input
                  type="text"
                  className="text-input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.replace(/^@+/, ''))}
                  placeholder="username"
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Email</label>
                <input
                  type="email"
                  className="text-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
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
                <label className="form-label">Bio</label>
                <input
                  type="text"
                  className="text-input"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  maxLength={120}
                  placeholder="Write a short bio..."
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
          </>
        )}
      </div>
    </div>
  );
};
