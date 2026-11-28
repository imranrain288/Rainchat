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
  Sun,
  Moon,
  UsersRound,
  UserPlus,
  Star,
  MoreVertical,
  Check,
  X,
} from 'lucide-react';

export const Sidebar = ({ isMobileOpen, onSelectUser, theme, onToggleTheme }) => {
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

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onToggleTheme();
                      setIsSidebarMenuOpen(false);
                    }}
                  >
                    {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                    <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
                  </button>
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
    </aside>
  );
};
