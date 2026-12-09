import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { ConversationList } from './ConversationList';
import { StoryBar } from './StoryBar';
import { UserProfileModal } from './UserProfileModal';
import { AddContactModal } from './AddContactModal';
import {
  Search,
  LogOut,
  Settings,
  Palette,
  Laptop,
  Monitor,
  Smartphone,
  UsersRound,
  UserPlus,
  Star,
  MoreVertical,
  Check,
  X,
  QrCode,
  Copy,
  RefreshCw,
} from 'lucide-react';
import QRCode from 'qrcode';
import { api } from '../services/api';

const buildDeviceLinkQrPayload = (code) => {
  if (!code) return '';
  const configuredOrigin = (import.meta.env.VITE_APP_URL || '').trim().replace(/\/+$/, '');
  if (configuredOrigin) {
    return `${configuredOrigin}/?linkCode=${encodeURIComponent(code)}`;
  }
  if (
    typeof window !== 'undefined' &&
    /^https?:\/\//i.test(window.location.origin) &&
    !/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname)
  ) {
    return `${window.location.origin}/?linkCode=${encodeURIComponent(code)}`;
  }
  return `conversa://link?code=${encodeURIComponent(code)}`;
};

const CHAT_THEMES = [
  { id: 'midnight', label: 'Midnight', colors: ['#101522', '#6366f1'] },
  { id: 'light', label: 'Sand', colors: ['#ffffff', '#d49a38'] },
  { id: 'ocean', label: 'Ocean', colors: ['#082f49', '#06b6d4'] },
  { id: 'forest', label: 'Forest', colors: ['#12372a', '#34d399'] },
  { id: 'rose', label: 'Rose', colors: ['#4a1d32', '#fb7185'] },
  { id: 'lavender', label: 'Lavender', colors: ['#30234e', '#a78bfa'] },
];

export const Sidebar = ({ isMobileOpen, onSelectUser, theme, onSelectTheme }) => {
  const { user, logout } = useAuth();
  const { users, createGroup } = useChat();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeView, setActiveView] = useState('people');
  const [isSidebarMenuOpen, setIsSidebarMenuOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [isAddContactModalOpen, setIsAddContactModalOpen] = useState(false);
  const [contactInitialQuery, setContactInitialQuery] = useState('');
  const [groupName, setGroupName] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);
  const [groupError, setGroupError] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [isDevicesModalOpen, setIsDevicesModalOpen] = useState(false);
  const [linkedDevices, setLinkedDevices] = useState([]);
  const [currentDeviceId, setCurrentDeviceId] = useState('');
  const [linkCode, setLinkCode] = useState('');
  const [linkQrDataUrl, setLinkQrDataUrl] = useState('');
  const [linkExpiresAt, setLinkExpiresAt] = useState(null);
  const [linkSecondsLeft, setLinkSecondsLeft] = useState(0);
  const [refreshingLinkCode, setRefreshingLinkCode] = useState(false);
  const [copiedLinkCode, setCopiedLinkCode] = useState(false);
  const [deviceError, setDeviceError] = useState('');
  const sidebarMenuRef = useRef(null);

  useEffect(() => {
    if (!isSidebarMenuOpen) return undefined;

    const handleOutsideClick = (event) => {
      if (sidebarMenuRef.current && !sidebarMenuRef.current.contains(event.target)) {
        setIsSidebarMenuOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsSidebarMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSidebarMenuOpen]);

  const handleCreateGroup = async (event) => {
    event.preventDefault();
    setGroupError('');
    try {
      setCreatingGroup(true);
      await createGroup(groupName, selectedMemberIds);
      setIsGroupModalOpen(false);
      setGroupName('');
      setSelectedMemberIds([]);
    } catch (error) {
      setGroupError(error.message || 'Could not create this group.');
    } finally {
      setCreatingGroup(false);
    }
  };

  useEffect(() => {
    if (!linkCode) {
      setLinkQrDataUrl('');
      return undefined;
    }
    let cancelled = false;
    const payload = buildDeviceLinkQrPayload(linkCode);
    QRCode.toDataURL(payload, {
      width: 210,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setLinkQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setLinkQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [linkCode]);

  useEffect(() => {
    if (!isDevicesModalOpen || !linkExpiresAt) {
      setLinkSecondsLeft(0);
      return undefined;
    }
    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((linkExpiresAt - Date.now()) / 1000));
      setLinkSecondsLeft(remaining);
    };
    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [isDevicesModalOpen, linkExpiresAt]);

  const openLinkedDevices = async () => {
    setIsSidebarMenuOpen(false);
    setIsDevicesModalOpen(true);
    setDeviceError('');
    setCopiedLinkCode(false);
    try {
      const [devicesResult, codeResult] = await Promise.all([api.getLinkedDevices(), api.createDeviceLinkCode()]);
      setLinkedDevices(devicesResult.devices || []);
      setCurrentDeviceId(devicesResult.currentDeviceId || '');
      setLinkCode(codeResult.code || '');
      const expiryMs = codeResult.expiresAt
        ? new Date(codeResult.expiresAt).getTime()
        : Date.now() + 5 * 60 * 1000;
      setLinkExpiresAt(Number.isFinite(expiryMs) ? expiryMs : Date.now() + 5 * 60 * 1000);
    } catch (error) {
      setDeviceError(error.message || 'Could not load linked devices.');
    }
  };

  const handleRefreshLinkCode = async () => {
    if (refreshingLinkCode) return;
    setDeviceError('');
    setCopiedLinkCode(false);
    try {
      setRefreshingLinkCode(true);
      const codeResult = await api.createDeviceLinkCode();
      setLinkCode(codeResult.code || '');
      const expiryMs = codeResult.expiresAt
        ? new Date(codeResult.expiresAt).getTime()
        : Date.now() + 5 * 60 * 1000;
      setLinkExpiresAt(Number.isFinite(expiryMs) ? expiryMs : Date.now() + 5 * 60 * 1000);
    } catch (error) {
      setDeviceError(error.message || 'Could not generate a new linking QR code.');
    } finally {
      setRefreshingLinkCode(false);
    }
  };

  const handleCopyLinkCode = async () => {
    if (!linkCode) return;
    try {
      await navigator.clipboard.writeText(linkCode);
      setCopiedLinkCode(true);
      setTimeout(() => setCopiedLinkCode(false), 2000);
    } catch {
      setDeviceError('Could not copy linking code.');
    }
  };

  const formatCountdown = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
  };

  const handleUnlinkDevice = async (deviceId) => {
    try {
      await api.unlinkDevice(deviceId);
      setLinkedDevices((devices) => devices.filter((device) => device._id !== deviceId));
    } catch (error) {
      setDeviceError(error.message || 'Could not unlink this device.');
    }
  };

  const DeviceIcon = ({ type }) => (type === 'phone' ? <Smartphone size={19} /> : type === 'desktop' ? <Monitor size={19} /> : <Laptop size={19} />);

  return (
    <aside className={`sidebar ${isMobileOpen ? '' : 'hidden-mobile'}`}>
      {/* Top User Profile Header */}
      <div className="sidebar-header">
        <div className="user-profile-bar">
          <div
            className="profile-avatar-info"
            onClick={() => setIsProfileModalOpen(true)}
            title="Edit profile & avatar"
          >
            <div className="avatar-wrapper">
              <img
                src={
                  user?.avatar ||
                  `https://api.dicebear.com/7.x/notionists/svg?seed=${user?.username}&backgroundColor=b6e3f4`
                }
                alt={user?.fullName}
                className="avatar-img"
              />
            </div>
            <div className="user-text-info">
              <span className="user-name">{user?.fullName}</span>
              <span className="user-username">@{user?.username}</span>
            </div>
          </div>

          <div className="profile-actions">
            <div className="chat-history-menu" ref={sidebarMenuRef}>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setIsSidebarMenuOpen((open) => !open)}
                title="Menu"
                aria-label="Open menu"
                aria-expanded={isSidebarMenuOpen}
              >
                <MoreVertical size={20} />
              </button>
              {isSidebarMenuOpen && (
                <div className="chat-history-menu-panel sidebar-menu-panel" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActiveView((prev) => (prev === 'starred' ? 'people' : 'starred'));
                      setIsSidebarMenuOpen(false);
                    }}
                  >
                    <Star size={16} />
                    <span className="sidebar-menu-label">Starred</span>
                    {activeView === 'starred' && <Check size={15} className="sidebar-menu-check" />}
                  </button>

                  <div className="sidebar-menu-divider" role="separator" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsSidebarMenuOpen(false);
                      setContactInitialQuery('');
                      setIsAddContactModalOpen(true);
                    }}
                  >
                    <UserPlus size={16} />
                    <span>Add contact / Invite</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsSidebarMenuOpen(false);
                      setIsGroupModalOpen(true);
                    }}
                  >
                    <UsersRound size={16} />
                    <span>Create group</span>
                  </button>

                  <div className="sidebar-menu-divider" role="separator" />

                  <button type="button" role="menuitem" onClick={openLinkedDevices}>
                    <Laptop size={16} />
                    <span>Linked devices</span>
                  </button>

                  <div className="theme-picker" role="group" aria-label="Chat theme">
                    <div className="theme-picker-label"><Palette size={16} /><span>Theme</span></div>
                    <div className="theme-options">
                      {CHAT_THEMES.map((option) => {
                        const isActive = theme === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            className={`theme-option ${isActive ? 'active' : ''}`}
                            onClick={() => {
                              onSelectTheme(option.id);
                              setIsSidebarMenuOpen(false);
                            }}
                            aria-pressed={isActive}
                          >
                            <span className="theme-option-preview" style={{ background: `linear-gradient(135deg, ${option.colors[0]} 52%, ${option.colors[1]} 52%)` }} />
                            <span>{option.label}</span>
                            {isActive && <Check size={14} />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsSidebarMenuOpen(false);
                      setIsProfileModalOpen(true);
                    }}
                  >
                    <Settings size={16} />
                    <span>Settings</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="danger"
                    onClick={() => {
                      setIsSidebarMenuOpen(false);
                      logout();
                    }}
                  >
                    <LogOut size={16} />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Search registered users */}
        <div className="search-container">
          <Search size={16} className="search-icon" />
          <input
            type="text"
            className="search-input"
            placeholder="Search registered members..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Instagram-style Stories Tray */}
      <StoryBar onSelectUser={onSelectUser} />

      {/* Scrollable Conversation List */}
      <ConversationList
        searchQuery={searchQuery}
        activeView={activeView}
        onChangeView={setActiveView}
        onSelectUser={onSelectUser}
        onOpenAddContact={(prefill = '') => {
          setContactInitialQuery(prefill);
          setIsAddContactModalOpen(true);
        }}
      />

      {/* User Profile Modal */}
      <UserProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
      />

      {/* Add Contact & Invite Modal */}
      <AddContactModal
        isOpen={isAddContactModalOpen}
        onClose={() => setIsAddContactModalOpen(false)}
        onStartChat={onSelectUser}
        initialQuery={contactInitialQuery}
      />
      {isGroupModalOpen && (
        <div className="group-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setIsGroupModalOpen(false);
        }}>
          <form className="group-modal" onSubmit={handleCreateGroup} aria-labelledby="create-group-title">
            <div className="group-modal-heading">
              <div><h2 id="create-group-title">Create a group</h2><p>Start a conversation with your people.</p></div>
              <button type="button" className="icon-btn" onClick={() => setIsGroupModalOpen(false)} aria-label="Close group form"><X size={18} /></button>
            </div>
            <label className="form-label" htmlFor="group-name">Group name</label>
            <input id="group-name" className="text-input group-name-input" value={groupName} onChange={(event) => setGroupName(event.target.value)} maxLength={80} required />
            <span className="form-label group-members-label">Choose at least two members. Everyone must sign in once to set up encryption.</span>
            <div className="group-member-options">
              {users.filter((person) => !person.isGroup).map((person) => (
                <label key={person._id} className="group-member-option">
                  <input
                    type="checkbox"
                    disabled={!person.encryptionPublicKey}
                    checked={selectedMemberIds.includes(person._id)}
                    onChange={(event) => setSelectedMemberIds((current) => event.target.checked ? [...current, person._id] : current.filter((id) => id !== person._id))}
                  />
                  <img src={person.avatar || `https://api.dicebear.com/7.x/notionists/svg?seed=${person.username}`} alt="" />
                  <span>{person.fullName}{!person.encryptionPublicKey && ' (encryption not set up)'}</span>
                </label>
              ))}
            </div>
            {groupError && <p className="composer-error" role="alert">{groupError}</p>}
            <button type="submit" className="btn-primary" disabled={creatingGroup || groupName.trim().length < 2 || selectedMemberIds.length < 2}>
              {creatingGroup ? 'Creating…' : 'Create group'}
            </button>
          </form>
        </div>
      )}
      {isDevicesModalOpen && (
        <div className="modal-overlay" onMouseDown={(event) => event.target === event.currentTarget && setIsDevicesModalOpen(false)}>
          <section className="modal-card linked-devices-modal" role="dialog" aria-modal="true" aria-labelledby="linked-devices-title">
            <div className="modal-header">
              <div><h2 id="linked-devices-title">Linked devices</h2><p>Use Conversa on your laptop, desktop, or phone.</p></div>
              <button type="button" className="icon-btn" onClick={() => setIsDevicesModalOpen(false)} aria-label="Close linked devices"><X size={18} /></button>
            </div>
            <div className="link-code-card">
              <span className="link-code-heading">
                <QrCode size={15} /> Link a new device
              </span>
              <div className={`link-qr-box ${linkExpiresAt && linkSecondsLeft === 0 ? 'expired' : ''}`}>
                {linkQrDataUrl ? (
                  <img src={linkQrDataUrl} alt="Device linking QR code" className="link-qr-image" />
                ) : (
                  <div className="link-qr-placeholder">Generating QR…</div>
                )}
              </div>
              <strong>{linkCode || 'Loading…'}</strong>
              <div className="link-code-actions">
                <button
                  type="button"
                  className="link-code-action-btn"
                  onClick={handleCopyLinkCode}
                  disabled={!linkCode}
                >
                  {copiedLinkCode ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedLinkCode ? 'Copied' : 'Copy code'}</span>
                </button>
                <button
                  type="button"
                  className="link-code-action-btn"
                  onClick={handleRefreshLinkCode}
                  disabled={refreshingLinkCode}
                >
                  <RefreshCw size={14} className={refreshingLinkCode ? 'spin' : ''} />
                  <span>{refreshingLinkCode ? 'Generating…' : 'New QR'}</span>
                </button>
              </div>
              <p>
                {linkExpiresAt && linkSecondsLeft === 0
                  ? 'Code expired. Tap “New QR” to generate a fresh code.'
                  : `Scan this QR code or enter the code on another device under “Link device”.${linkSecondsLeft > 0 ? ` Expires in ${formatCountdown(linkSecondsLeft)}.` : ' Expires in 5 minutes.'}`}
              </p>
            </div>
            <div className="linked-device-list">
              {linkedDevices.map((device) => {
                const isCurrent = device.deviceId === currentDeviceId;
                return <div className="linked-device-row" key={device._id}>
                  <DeviceIcon type={device.deviceType} />
                  <div><strong>{device.name}</strong><span>{isCurrent ? 'This device' : `Last active ${new Date(device.lastActiveAt).toLocaleDateString()}`}</span></div>
                  {!isCurrent && <button type="button" onClick={() => handleUnlinkDevice(device._id)}>Unlink</button>}
                </div>;
              })}
            </div>
            {deviceError && <p className="composer-error" role="alert">{deviceError}</p>}
          </section>
        </div>
      )}
    </aside>
  );
};
