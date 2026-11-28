import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  UserPlus,
  User,
  Phone,
  Mail,
  MessageSquare,
  Share2,
  Copy,
  Check,
  Send,
  Trash2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import {
  isValidPhone,
  normalizePhone,
  getLocalContacts,
  saveLocalContact,
  removeLocalContact,
  findMatchingRegisteredUser,
  mergeContactsLists,
  buildInviteMessage,
  buildSmsInviteUrl,
  buildEmailInviteUrl,
} from '../services/contacts.service';

export const AddContactModal = ({ isOpen, onClose, onStartChat, initialQuery = '' }) => {
  const { user } = useAuth();
  const { users, loadUsers } = useChat();

  const [activeTab, setActiveTab] = useState('add'); // 'add' | 'contacts'
  const [contactName, setContactName] = useState('');
  const [contactInput, setContactInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [resultCard, setResultCard] = useState(null); // { contact, isRegistered, matchedUser }
  const [contacts, setContacts] = useState([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [shareStatus, setShareStatus] = useState('');

  const refreshContacts = useCallback(async () => {
    if (!user?._id) return;
    const localList = getLocalContacts(user._id);
    setLoadingContacts(true);
    try {
      const res = await api.getContacts();
      if (res.success && Array.isArray(res.contacts)) {
        setContacts(mergeContactsLists(res.contacts, localList, users));
        return;
      }
    } catch {
      // Remote backend may not have /api/users/contacts deployed yet; use local contacts store
    } finally {
      setLoadingContacts(false);
    }
    setContacts(mergeContactsLists([], localList, users));
  }, [user?._id, users]);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setResultCard(null);
    setShareStatus('');
    if (initialQuery) {
      const trimmed = initialQuery.trim();
      if (trimmed.includes('@') || /\d{5,}/.test(trimmed)) {
        setContactInput(trimmed);
        setContactName('');
      } else {
        setContactName(trimmed);
        setContactInput('');
      }
      setActiveTab('add');
    }
    refreshContacts();
  }, [isOpen, initialQuery, refreshContacts]);

  if (!isOpen) return null;

  const parseContactInput = (rawValue) => {
    const trimmed = String(rawValue || '').trim();
    if (!trimmed) return { error: 'Enter a phone number or email address.' };
    if (trimmed.includes('@')) {
      const emailRegex = /^[a-zA-Z][a-zA-Z0-9._%+-]*@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      if (!emailRegex.test(trimmed)) {
        return { error: 'Please enter a valid email address.' };
      }
      return { phone: '', email: trimmed.toLowerCase() };
    }
    if (!isValidPhone(trimmed)) {
      return { error: 'Enter a valid phone number (7–15 digits) or email address.' };
    }
    return { phone: normalizePhone(trimmed), email: '' };
  };

  const handleSaveContact = async (e) => {
    e.preventDefault();
    setError('');
    setShareStatus('');
    setResultCard(null);

    const trimmedName = contactName.trim();
    if (!trimmedName) {
      setError('Please enter the contact name.');
      return;
    }

    const parsed = parseContactInput(contactInput);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }

    setSubmitting(true);
    try {
      let savedResult = null;
      try {
        const res = await api.addContact({
          name: trimmedName,
          phone: parsed.phone,
          email: parsed.email,
        });
        if (res.success && res.contact) {
          savedResult = {
            contact: res.contact,
            isRegistered: Boolean(res.isRegistered),
            matchedUser: res.matchedUser || null,
          };
          saveLocalContact(user._id, res.contact);
        }
      } catch {
        // Resilient local fallback if remote backend hasn't deployed /api/users/contacts
        const localSaved = saveLocalContact(user._id, {
          name: trimmedName,
          phone: parsed.phone,
          email: parsed.email,
          invited: true,
        });
        const matched = findMatchingRegisteredUser(localSaved, users);
        savedResult = {
          contact: { ...localSaved, isRegistered: Boolean(matched), matchedUser: matched },
          isRegistered: Boolean(matched),
          matchedUser: matched,
        };
      }

      if (savedResult) {
        setResultCard(savedResult);
        setContactName('');
        setContactInput('');
        refreshContacts();
        if (savedResult.isRegistered) {
          loadUsers();
        }
      }
    } catch (err) {
      setError(err.message || 'Could not save contact.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveContact = async (contactId) => {
    removeLocalContact(user?._id, contactId);
    setContacts((prev) => prev.filter((c) => String(c._id) !== String(contactId)));
    if (!String(contactId).startsWith('local_contact_')) {
      try {
        await api.removeContact(contactId);
      } catch {
        // Ignore remote error
      }
    }
  };

  const handleStartChatWithMatch = (matchedUser) => {
    if (!matchedUser) return;
    const sidebarMatch =
      users.find((u) => String(u._id) === String(matchedUser._id)) || matchedUser;
    onStartChat?.(sidebarMatch);
    onClose();
  };

  const handleCopyInvite = async (contact) => {
    const inviteText = buildInviteMessage({
      contactName: contact?.name || '',
      inviterName: user?.fullName || 'Your friend',
    });
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteText);
      } else {
        const tempInput = document.createElement('textarea');
        tempInput.value = inviteText;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
      }
      const key = String(contact?._id || 'quick');
      setCopiedId(key);
      setShareStatus('Invite message copied! Paste it in any messaging app.');
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2500);
    } catch {
      setShareStatus(inviteText);
    }
  };

  const handleNativeShare = async (contact) => {
    const inviteText = buildInviteMessage({
      contactName: contact?.name || '',
      inviterName: user?.fullName || 'Your friend',
    });
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Join me on Conversa',
          text: inviteText,
        });
        setShareStatus('Invite shared!');
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    await handleCopyInvite(contact);
  };

  const handleSmsInvite = (contact) => {
    if (!contact?.phone) return;
    const inviteText = buildInviteMessage({
      contactName: contact.name,
      inviterName: user?.fullName || 'Your friend',
    });
    window.location.href = buildSmsInviteUrl(contact.phone, inviteText);
  };

  const handleEmailInvite = (contact) => {
    if (!contact?.email) return;
    const inviteText = buildInviteMessage({
      contactName: contact.name,
      inviterName: user?.fullName || 'Your friend',
    });
    window.location.href = buildEmailInviteUrl(contact.email, inviteText);
  };

  const registeredContacts = contacts.filter((c) => c.isRegistered);
  const inviteContacts = contacts.filter((c) => !c.isRegistered);

  return (
    <div
      className="modal-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal-card add-contact-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-contact-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <UserPlus size={20} style={{ color: '#1b42be' }} />
            <h3 className="modal-title" id="add-contact-modal-title">
              Contacts & Invite
            </h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close contacts modal">
            <X size={18} />
          </button>
        </div>

        <div className="contact-modal-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'add'}
            className={activeTab === 'add' ? 'active' : ''}
            onClick={() => setActiveTab('add')}
          >
            <UserPlus size={15} />
            <span>New Contact</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'contacts'}
            className={activeTab === 'contacts' ? 'active' : ''}
            onClick={() => setActiveTab('contacts')}
          >
            <Phone size={15} />
            <span>Saved ({contacts.length})</span>
          </button>
        </div>

        {activeTab === 'add' ? (
          <div className="contact-modal-body">
            <p className="contact-modal-hint">
              Add a friend by phone number or email. If they&apos;re already on Conversa you can chat right away — otherwise invite them in one tap!
            </p>

            {error && (
              <div className="alert-box alert-error" role="alert">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSaveContact}>
              <div className="form-group">
                <label className="form-label" htmlFor="new-contact-name">
                  Contact Name
                </label>
                <div className="input-container">
                  <User className="input-icon" size={17} />
                  <input
                    id="new-contact-name"
                    type="text"
                    className="text-input"
                    placeholder="e.g. Imran"
                    value={contactName}
                    onChange={(e) => {
                      setContactName(e.target.value);
                      setError('');
                    }}
                    maxLength={80}
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="new-contact-identifier">
                  Phone Number or Email
                </label>
                <div className="input-container">
                  <Phone className="input-icon" size={17} />
                  <input
                    id="new-contact-identifier"
                    type="text"
                    className="text-input"
                    placeholder=""
                    value={contactInput}
                    onChange={(e) => {
                      setContactInput(e.target.value);
                      setError('');
                    }}
                    required
                  />
                </div>
              </div>

              <button type="submit" className="btn-primary" disabled={submitting}>
                <UserPlus size={17} />
                <span>{submitting ? 'Checking contact...' : 'Save Contact'}</span>
              </button>
            </form>

            {resultCard && (
              <div className={`contact-result-card ${resultCard.isRegistered ? 'registered' : 'invite'}`}>
                {resultCard.isRegistered && resultCard.matchedUser ? (
                  <>
                    <div className="contact-result-header">
                      <CheckCircle2 size={18} style={{ color: '#10b981' }} />
                      <strong>{resultCard.contact.name} is on Conversa!</strong>
                    </div>
                    <div className="contact-result-user-row">
                      <img
                        src={
                          resultCard.matchedUser.avatar ||
                          `https://api.dicebear.com/7.x/notionists/svg?seed=${resultCard.matchedUser.username}&backgroundColor=b6e3f4`
                        }
                        alt={resultCard.matchedUser.fullName}
                        className="contact-mini-avatar"
                      />
                      <div className="contact-result-meta">
                        <span className="contact-result-name">{resultCard.matchedUser.fullName}</span>
                        <span className="contact-result-sub">
                          @{resultCard.matchedUser.username}
                          {resultCard.matchedUser.phone ? ` • ${resultCard.matchedUser.phone}` : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="contact-chat-btn"
                        onClick={() => handleStartChatWithMatch(resultCard.matchedUser)}
                      >
                        <MessageSquare size={15} />
                        <span>Chat</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="contact-result-header">
                      <Send size={17} style={{ color: '#1b42be' }} />
                      <strong>{resultCard.contact.name} isn&apos;t on Conversa yet</strong>
                    </div>
                    <p className="contact-invite-note">
                      Saved to your contacts ({resultCard.contact.phone || resultCard.contact.email}). Send them an invite link to join Conversa:
                    </p>
                    <div className="contact-invite-actions">
                      <button
                        type="button"
                        className="contact-invite-action primary"
                        onClick={() => handleNativeShare(resultCard.contact)}
                      >
                        <Share2 size={15} />
                        <span>Share</span>
                      </button>
                      {resultCard.contact.phone && (
                        <button
                          type="button"
                          className="contact-invite-action"
                          onClick={() => handleSmsInvite(resultCard.contact)}
                        >
                          <MessageSquare size={15} />
                          <span>SMS</span>
                        </button>
                      )}
                      {resultCard.contact.email && (
                        <button
                          type="button"
                          className="contact-invite-action"
                          onClick={() => handleEmailInvite(resultCard.contact)}
                        >
                          <Mail size={15} />
                          <span>Email</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="contact-invite-action"
                        onClick={() => handleCopyInvite(resultCard.contact)}
                      >
                        {copiedId === String(resultCard.contact._id) ? <Check size={15} /> : <Copy size={15} />}
                        <span>{copiedId === String(resultCard.contact._id) ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="quick-invite-banner">
              <div className="quick-invite-text">
                <strong>Invite friends to Conversa</strong>
                <span>Share your invite link like WhatsApp</span>
              </div>
              <div className="quick-invite-btns">
                <button
                  type="button"
                  className="contact-invite-action primary"
                  onClick={() => handleNativeShare({ _id: 'quick', name: '' })}
                >
                  <Share2 size={14} />
                  <span>Share Link</span>
                </button>
                <button
                  type="button"
                  className="contact-invite-action"
                  onClick={() => handleCopyInvite({ _id: 'quick', name: '' })}
                >
                  {copiedId === 'quick' ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedId === 'quick' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            {shareStatus && <p className="contact-share-toast">{shareStatus}</p>}
          </div>
        ) : (
          <div className="contact-modal-body contact-saved-list">
            {loadingContacts && contacts.length === 0 ? (
              <p className="contact-empty-state">Loading saved contacts...</p>
            ) : contacts.length === 0 ? (
              <div className="contact-empty-state">
                <UserPlus size={28} style={{ opacity: 0.6 }} />
                <p>No saved contacts yet.</p>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ width: 'auto', padding: '0.55rem 1rem', fontSize: '0.84rem' }}
                  onClick={() => setActiveTab('add')}
                >
                  + Add your first contact
                </button>
              </div>
            ) : (
              <>
                {registeredContacts.length > 0 && (
                  <div className="contact-section-group">
                    <span className="contact-section-heading">On Conversa ({registeredContacts.length})</span>
                    {registeredContacts.map((item) => (
                      <div key={item._id} className="saved-contact-row">
                        <img
                          src={
                            item.matchedUser?.avatar ||
                            `https://api.dicebear.com/7.x/notionists/svg?seed=${item.matchedUser?.username || item.name}&backgroundColor=b6e3f4`
                          }
                          alt={item.name}
                          className="contact-mini-avatar"
                        />
                        <div className="contact-result-meta">
                          <span className="contact-result-name">{item.name}</span>
                          <span className="contact-result-sub">
                            {item.phone || item.email}
                          </span>
                        </div>
                        <div className="saved-contact-actions">
                          <button
                            type="button"
                            className="contact-chat-btn"
                            onClick={() => handleStartChatWithMatch(item.matchedUser)}
                          >
                            <MessageSquare size={14} />
                            <span>Chat</span>
                          </button>
                          <button
                            type="button"
                            className="icon-btn danger"
                            onClick={() => handleRemoveContact(item._id)}
                            title="Remove contact"
                            aria-label={`Remove ${item.name}`}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {inviteContacts.length > 0 && (
                  <div className="contact-section-group">
                    <span className="contact-section-heading">Invite to Conversa ({inviteContacts.length})</span>
                    {inviteContacts.map((item) => (
                      <div key={item._id} className="saved-contact-row">
                        <div className="contact-initial-avatar">
                          {(item.name || '?').slice(0, 1).toUpperCase()}
                        </div>
                        <div className="contact-result-meta">
                          <span className="contact-result-name">{item.name}</span>
                          <span className="contact-result-sub">
                            {item.phone || item.email}
                          </span>
                        </div>
                        <div className="saved-contact-actions">
                          <button
                            type="button"
                            className="contact-invite-pill"
                            onClick={() =>
                              item.phone
                                ? handleSmsInvite(item)
                                : item.email
                                  ? handleEmailInvite(item)
                                  : handleNativeShare(item)
                            }
                          >
                            <Send size={13} />
                            <span>Invite</span>
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => handleCopyInvite(item)}
                            title="Copy invite"
                            aria-label={`Copy invite for ${item.name}`}
                          >
                            {copiedId === String(item._id) ? <Check size={15} /> : <Copy size={15} />}
                          </button>
                          <button
                            type="button"
                            className="icon-btn danger"
                            onClick={() => handleRemoveContact(item._id)}
                            title="Remove contact"
                            aria-label={`Remove ${item.name}`}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
            {shareStatus && <p className="contact-share-toast">{shareStatus}</p>}
          </div>
        )}
      </div>
    </div>
  );
};
