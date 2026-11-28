import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  User,
  AtSign,
  Mail,
  Phone,
  Calendar,
  UsersRound,
  Copy,
  Check,
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../services/api';

export const ContactProfileModal = ({
  isOpen,
  onClose,
  target,
  isOnline = false,
  onlineUsers = [],
  currentUserId = null,
}) => {
  const [inspectedUser, setInspectedUser] = useState(null);
  const [profileDetails, setProfileDetails] = useState(null);
  const [loading, setLoading] = useState(false);
  const [copiedField, setCopiedField] = useState('');

  // Active target is either a member drilled into from a group, or the chat target itself
  const activeTarget = inspectedUser || target;
  const isGroupView = Boolean(activeTarget?.isGroup);

  useEffect(() => {
    if (!isOpen) {
      setInspectedUser(null);
      setProfileDetails(null);
      setCopiedField('');
    }
  }, [isOpen]);

  useEffect(() => {
    setInspectedUser(null);
  }, [target?._id]);

  useEffect(() => {
    if (!isOpen || !activeTarget?._id || isGroupView) {
      setProfileDetails(null);
      setLoading(false);
      return undefined;
    }

    let isMounted = true;
    setProfileDetails(activeTarget);
    setLoading(true);

    api
      .getUserProfile(activeTarget._id)
      .then((res) => {
        if (isMounted && res?.success && res.user) {
          setProfileDetails((prev) => ({ ...prev, ...res.user }));
        }
      })
      .catch(() => {
        // Keep cached conversation target details if network fetch fails
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, activeTarget?._id, isGroupView]);

  if (!isOpen || !activeTarget) return null;

  const displayUser = profileDetails || activeTarget;
  const displayIsOnline = !isGroupView && (
    inspectedUser
      ? onlineUsers.includes(String(displayUser._id))
      : isOnline || onlineUsers.includes(String(displayUser._id))
  );

  const handleCopyValue = async (fieldKey, value) => {
    if (!value) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      }
      setCopiedField(fieldKey);
      setTimeout(() => setCopiedField((prev) => (prev === fieldKey ? '' : prev)), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const formatJoinedDate = (isoString) => {
    if (!isoString) return '';
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
  };

  const formatLastSeen = (isoString) => {
    if (!isoString) return 'Offline';
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return 'Offline';
    return `Last seen ${d.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  };

  return createPortal(
    <div
      className="camera-modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="schedule-modal-card contact-profile-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="contact-profile-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="schedule-modal-header">
          <div className="schedule-modal-title" id="contact-profile-title">
            {inspectedUser && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => setInspectedUser(null)}
                title="Back to group info"
                aria-label="Back to group info"
                style={{ padding: '0.25rem', marginRight: '0.15rem' }}
              >
                <ArrowLeft size={17} />
              </button>
            )}
            {isGroupView ? (
              <UsersRound size={19} className="schedule-title-icon" />
            ) : (
              <User size={19} className="schedule-title-icon" />
            )}
            <span>{isGroupView ? 'Group Info' : 'User Profile'}</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            title="Close"
            aria-label="Close profile"
          >
            <X size={18} />
          </button>
        </div>

        <div className="schedule-modal-body contact-profile-body">
          {/* Avatar + Primary Identity */}
          <div className="contact-profile-hero">
            <div className="contact-profile-avatar-wrap">
              {isGroupView ? (
                <div className="contact-profile-group-icon">
                  <UsersRound size={36} />
                </div>
              ) : (
                <>
                  <img
                    src={
                      displayUser.avatar ||
                      `https://api.dicebear.com/7.x/notionists/svg?seed=${displayUser.username}&backgroundColor=b6e3f4`
                    }
                    alt={displayUser.fullName}
                    className="avatar-img"
                  />
                  <span className={`status-badge ${displayIsOnline ? 'online' : 'offline'}`} />
                </>
              )}
            </div>

            <h3 className="contact-profile-name">{displayUser.fullName}</h3>

            {!isGroupView ? (
              <div className="contact-profile-presence">
                <span className={`status-dot ${displayIsOnline ? 'online' : 'offline'}`} />
                <span>{displayIsOnline ? 'Active now' : formatLastSeen(displayUser.lastSeen)}</span>
              </div>
            ) : (
              <p className="contact-profile-sub">
                {(displayUser.participants || []).length} member{(displayUser.participants || []).length === 1 ? '' : 's'}
              </p>
            )}
          </div>

          {isGroupView ? (
            <div className="profile-detail-list">
              <span className="contact-section-heading">Group Members</span>
              {(displayUser.participants || []).map((member) => {
                const memberId = String(member._id || member);
                const isSelf = String(currentUserId || '') === memberId;
                const memberOnline = onlineUsers.includes(memberId);
                return (
                  <button
                    key={memberId}
                    type="button"
                    className="group-member-profile-row"
                    onClick={() => {
                      if (!isSelf && member?._id) setInspectedUser(member);
                    }}
                    disabled={isSelf}
                    title={isSelf ? 'You' : `View ${member.fullName}'s profile`}
                  >
                    <div className="avatar-wrapper" style={{ width: 36, height: 36 }}>
                      <img
                        src={
                          member.avatar ||
                          `https://api.dicebear.com/7.x/notionists/svg?seed=${member.username || member.fullName}&backgroundColor=b6e3f4`
                        }
                        alt={member.fullName}
                        className="avatar-img"
                      />
                      <span className={`status-badge ${memberOnline ? 'online' : 'offline'}`} />
                    </div>
                    <div className="contact-result-meta">
                      <span className="contact-result-name">
                        {member.fullName}{isSelf ? ' (You)' : ''}
                      </span>
                      {member.username && (
                        <span className="contact-result-sub">@{member.username}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="profile-detail-list">
              {displayUser.username && (
                <div className="profile-detail-row">
                  <AtSign size={16} className="profile-detail-icon" />
                  <div className="profile-detail-content">
                    <span className="profile-detail-label">Username</span>
                    <span className="profile-detail-value">@{displayUser.username}</span>
                  </div>
                </div>
              )}

              {displayUser.phone && (
                <div className="profile-detail-row">
                  <Phone size={16} className="profile-detail-icon" />
                  <div className="profile-detail-content">
                    <span className="profile-detail-label">Phone Number</span>
                    <span className="profile-detail-value">{displayUser.phone}</span>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => handleCopyValue('phone', displayUser.phone)}
                    title="Copy phone number"
                    aria-label="Copy phone number"
                  >
                    {copiedField === 'phone' ? <Check size={15} /> : <Copy size={15} />}
                  </button>
                </div>
              )}

              {displayUser.email && (
                <div className="profile-detail-row">
                  <Mail size={16} className="profile-detail-icon" />
                  <div className="profile-detail-content">
                    <span className="profile-detail-label">Email Address</span>
                    <span className="profile-detail-value">{displayUser.email}</span>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => handleCopyValue('email', displayUser.email)}
                    title="Copy email address"
                    aria-label="Copy email address"
                  >
                    {copiedField === 'email' ? <Check size={15} /> : <Copy size={15} />}
                  </button>
                </div>
              )}

              {formatJoinedDate(displayUser.createdAt) && (
                <div className="profile-detail-row">
                  <Calendar size={16} className="profile-detail-icon" />
                  <div className="profile-detail-content">
                    <span className="profile-detail-label">Joined</span>
                    <span className="profile-detail-value">{formatJoinedDate(displayUser.createdAt)}</span>
                  </div>
                </div>
              )}

              {loading && (
                <p className="profile-loading-hint">Refreshing profile details…</p>
              )}

              <div className="profile-readonly-badge">
                <ShieldCheck size={14} />
                <span>View-only profile — only the account owner can edit these details.</span>
              </div>
            </div>
          )}
        </div>

        <div className="schedule-modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
