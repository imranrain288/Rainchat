import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useChat } from '../context/ChatContext';
import { useSocket } from '../context/SocketContext';
import { useAuth } from '../context/AuthContext';
import { MessageInput } from './MessageInput';
import { ChevronLeft, Check, CheckCheck, Reply, Pencil, Trash2, Star, X, MoreVertical, Eraser, Ban, FileText, UsersRound, Phone, Video, PhoneCall, Languages, RotateCcw, CalendarClock, Clock, Send, BarChart2, ShieldAlert, Eye, EyeOff, Flag, Pin, PinOff } from 'lucide-react';
import { useCall } from '../context/CallContext';
import { useEncryption } from '../context/EncryptionContext';
import { api } from '../services/api';
import { convert } from '../services/transliteration/index.js';
import { analyzeMessageContent } from '../services/spamFilter.service';

const TRANSLATE_OPTIONS = [
  { value: 'english', label: 'English' },
  { value: 'nepali', label: 'नेपाली' },
  { value: 'hindi', label: 'हिन्दी' },
  { value: 'devanagari', label: 'देवनागरी' },
  { value: 'roman', label: 'Roman' },
];

const PollCard = ({ message, currentUserId, onVote, onClose }) => {
  const poll = message.poll;
  if (!poll) return null;

  const totalVotes = (poll.options || []).reduce((sum, opt) => sum + (opt.voters?.length || 0), 0);
  const isCreator = String(message.senderId?._id || message.senderId) === String(currentUserId);

  return (
    <div className={`chat-poll-card ${poll.closed ? 'closed' : ''}`}>
      <div className="chat-poll-header">
        <div className="chat-poll-title">
          <BarChart2 size={16} className="poll-icon-badge" />
          <span>{poll.question}</span>
        </div>
        {poll.closed ? (
          <span className="poll-status-tag closed">Closed</span>
        ) : (
          isCreator && (
            <button
              type="button"
              className="poll-close-btn"
              onClick={onClose}
              title="Close poll to new votes"
            >
              Close
            </button>
          )
        )}
      </div>

      <div className="chat-poll-meta">
        <span>{totalVotes} vote{totalVotes === 1 ? '' : 's'}</span>
        <span>•</span>
        <span>{poll.allowMultipleAnswers ? 'Multiple choices' : 'Single choice'}</span>
      </div>

      <div className="chat-poll-options">
        {(poll.options || []).map((opt) => {
          const voteCount = opt.voters?.length || 0;
          const percentage = totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0;
          const hasVoted = (opt.voters || []).some((v) => String(v?._id || v) === String(currentUserId));

          return (
            <button
              key={opt.id}
              type="button"
              className={`chat-poll-option ${hasVoted ? 'voted' : ''}`}
              disabled={poll.closed}
              onClick={() => onVote(opt.id)}
            >
              <div
                className="chat-poll-progress"
                style={{ width: `${percentage}%` }}
              />
              <div className="chat-poll-option-content">
                <div className="chat-poll-option-left">
                  <span className={`poll-indicator ${poll.allowMultipleAnswers ? 'checkbox' : 'radio'} ${hasVoted ? 'checked' : ''}`}>
                    {hasVoted && (poll.allowMultipleAnswers ? <Check size={12} /> : <span className="poll-radio-dot" />)}
                  </span>
                  <span className="chat-poll-option-text">{opt.text}</span>
                </div>
                <div className="chat-poll-option-right">
                  {totalVotes > 0 && <span className="chat-poll-percentage">{percentage}%</span>}
                  <span className="chat-poll-count">({voteCount})</span>
                </div>
              </div>

              {opt.voters && opt.voters.length > 0 && (
                <div className="chat-poll-voters-row">
                  {opt.voters.slice(0, 5).map((v, i) => (
                    <span
                      key={v?._id || i}
                      className="chat-poll-voter-chip"
                      title={v?.fullName || 'Voter'}
                    >
                      {v?.avatar ? (
                        <img src={v.avatar} alt={v.fullName} className="chat-poll-voter-avatar" />
                      ) : (
                        <span className="chat-poll-voter-initial">{(v?.fullName || '?')[0]}</span>
                      )}
                    </span>
                  ))}
                  {opt.voters.length > 5 && (
                    <span className="chat-poll-voters-more">+{opt.voters.length - 5}</span>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const ChatWindow = ({ onBackToSidebar }) => {
  const {
    selectedUser,
    messages,
    loadingMessages,
    typingUsers,
    editMessage,
    deleteMessage,
    toggleFavoriteMessage,
    clearChatHistory,
    deleteConversationHistory,
    toggleConversationPin,
    setUserBlocked,
    scheduledMessages,
    scheduleMessage,
    cancelScheduledMessage,
    sendScheduledMessageNow,
    votePoll,
    closePoll,
    reportMessage,
  } = useChat();
  const { onlineUsers } = useSocket();
  const { call, startCall } = useCall();
  const {
    status: encryptionStatus,
    error: encryptionError,
    resetEncryptionIdentity,
  } = useEncryption();
  const { user: currentUser } = useAuth();
  const messagesEndRef = useRef(null);
  const previousStatusRef = useRef({ userId: null, online: false });
  const chatMenuRef = useRef(null);
  const [replyTo, setReplyTo] = useState(null);
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [editContent, setEditContent] = useState('');
  const [offlineNotice, setOfflineNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [isChatMenuOpen, setIsChatMenuOpen] = useState(false);
  const [isUpdatingBlock, setIsUpdatingBlock] = useState(false);
  const [isResettingEncryption, setIsResettingEncryption] = useState(false);
  const [shownOriginals, setShownOriginals] = useState({});
  const [messageTranslations, setMessageTranslations] = useState({});
  const [revealedSafetyMessages, setRevealedSafetyMessages] = useState({});
  const [isScheduledModalOpen, setIsScheduledModalOpen] = useState(false);
  const [isCreatingSchedule, setIsCreatingSchedule] = useState(false);
  const [scheduleText, setScheduleText] = useState('');
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleError, setScheduleError] = useState('');
  const [scheduleSubmitting, setScheduleSubmitting] = useState(false);

  // Close conversation action menu when clicking outside or pressing Escape
  useEffect(() => {
    if (!isChatMenuOpen) return;

    const handleOutsideClick = (event) => {
      if (chatMenuRef.current && !chatMenuRef.current.contains(event.target)) {
        setIsChatMenuOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsChatMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isChatMenuOpen]);

  const setScheduleQuickPreset = (minutes) => {
    const d = new Date(Date.now() + minutes * 60 * 1000);
    const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setScheduleDate(localIso);
    setScheduleError('');
  };

  const setScheduleTomorrowMorning = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setScheduleDate(localIso);
    setScheduleError('');
  };

  const handleScheduleSubmit = async (e) => {
    e?.preventDefault();
    const trimmed = scheduleText.trim();
    if (!trimmed) {
      setScheduleError('Please enter message text to schedule.');
      return;
    }
    if (!scheduleDate) {
      setScheduleError('Please pick a date and time.');
      return;
    }
    let chosenTime = new Date(scheduleDate);
    if (isNaN(chosenTime.getTime())) {
      setScheduleError('Please choose a valid date and time.');
      return;
    }
    const nowMs = Date.now();
    // If user selected a 1-minute preset and a minute boundary passed while typing,
    // bump to 30 seconds in the future instead of rejecting the submission
    if (chosenTime.getTime() <= nowMs + 6000 && chosenTime.getTime() >= nowMs - 60000) {
      chosenTime = new Date(nowMs + 30000);
    } else if (chosenTime.getTime() <= nowMs + 5000) {
      setScheduleError('Please choose a time in the future.');
      return;
    }

    try {
      setScheduleSubmitting(true);
      setScheduleError('');
      await scheduleMessage(trimmed, chosenTime.toISOString(), 'text');
      setScheduleText('');
      setScheduleDate('');
      setIsCreatingSchedule(false);
    } catch (err) {
      setScheduleError(err.message || 'Failed to schedule message.');
    } finally {
      setScheduleSubmitting(false);
    }
  };

  const currentScheduledMessages = (scheduledMessages || []).filter((msg) => {
    if (selectedUser?.isGroup) {
      return String(msg.conversationId) === String(selectedUser._id);
    }
    return String(msg.receiverId) === String(selectedUser?._id);
  });

  const getDefaultTranslateTarget = (sourceText, msg) => {
    if (msg?.isTransliterated && msg?.appliedPreference && msg.appliedPreference !== 'original') {
      return msg.appliedPreference === 'english' ? 'nepali' : 'english';
    }
    const userPref = currentUser?.displayPreference;
    if (userPref && userPref !== 'original') return userPref;
    // If source contains Devanagari characters, default to English; otherwise Nepali
    if (/[\u0900-\u097F]/.test(sourceText || '')) return 'english';
    return 'nepali';
  };

  const handleTranslateMessage = async (msg, requestedLang) => {
    const msgId = String(msg._id);
    const currentEntry = messageTranslations[msgId];
    const sourceText = msg.originalContent ?? msg.content;
    if (!sourceText) return;

    // If clicking the main action button while already open (without choosing a new language), toggle close
    if (!requestedLang && currentEntry?.open) {
      setMessageTranslations((prev) => ({
        ...prev,
        [msgId]: { ...prev[msgId], open: false },
      }));
      return;
    }

    let targetLang = requestedLang || currentEntry?.lang || getDefaultTranslateTarget(sourceText, msg);

    setMessageTranslations((prev) => ({
      ...prev,
      [msgId]: {
        open: true,
        lang: targetLang,
        text: prev[msgId]?.text || '',
        loading: true,
      },
    }));

    try {
      let res = await api.translateText(sourceText, targetLang);
      let translatedText = res?.result?.content ?? res?.translatedText ?? res?.text ?? sourceText;

      // If initial default translation returned identical text, automatically pick the contrasting language
      if (!requestedLang && translatedText.trim() === sourceText.trim()) {
        const altLang = targetLang === 'english' ? 'nepali' : 'english';
        const altRes = await api.translateText(sourceText, altLang);
        const altText = altRes?.result?.content ?? altRes?.translatedText ?? altRes?.text;
        if (altText && altText.trim() !== sourceText.trim()) {
          targetLang = altLang;
          translatedText = altText;
        }
      }

      setMessageTranslations((prev) => ({
        ...prev,
        [msgId]: {
          open: true,
          lang: targetLang,
          text: translatedText,
          loading: false,
        },
      }));
    } catch (error) {
      console.warn('Translation call failed, using local conversion:', error);
      const fallbackText = convert(sourceText, targetLang)?.text || sourceText;
      setMessageTranslations((prev) => ({
        ...prev,
        [msgId]: {
          open: true,
          lang: targetLang,
          text: fallbackText,
          loading: false,
        },
      }));
    }
  };

  const isOnline = selectedUser && !selectedUser.isGroup && onlineUsers.includes(selectedUser._id);
  const isTyping = selectedUser && !selectedUser.isGroup && typingUsers[selectedUser._id];
  const canResetEncryption = encryptionStatus === 'error' && (
    encryptionError.includes('already has an encryption key on another device')
    || encryptionError.includes('browser key does not match the account key')
  );

  const handleResetEncryption = async () => {
    const confirmed = window.confirm(
      'Reset this account’s encryption key for this device? Messages encrypted to the previous key may become permanently unreadable, including on other devices.',
    );
    if (!confirmed) return;

    setIsResettingEncryption(true);
    setActionError('');
    try {
      await resetEncryptionIdentity();
    } catch (error) {
      setActionError(error.message || 'Could not reset the encryption key.');
    } finally {
      setIsResettingEncryption(false);
    }
  };

  useEffect(() => {
    if (!selectedUser) return;
    const previousStatus = previousStatusRef.current;
    if (previousStatus.userId === selectedUser._id && previousStatus.online && !isOnline) {
      setOfflineNotice(`${selectedUser.fullName} went offline.`);
    }
    previousStatusRef.current = { userId: selectedUser._id, online: Boolean(isOnline) };
  }, [selectedUser, isOnline]);

  useEffect(() => {
    setReplyTo(null);
    setEditingMessageId(null);
    setEditContent('');
  }, [selectedUser?._id]);

  useEffect(() => {
    if (!offlineNotice) return undefined;
    const timeoutId = setTimeout(() => setOfflineNotice(''), 5000);
    return () => clearTimeout(timeoutId);
  }, [offlineNotice]);

  // Auto-scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  const formatMessageTime = (dateStr) => {
    if (!dateStr) return '';
    return new Date(dateStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const formatDateDivider = (dateStr) => {
    const date = new Date(dateStr);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const sameDay = (left, right) => left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth() && left.getDate() === right.getDate();
    if (sameDay(date, today)) return 'Today';
    if (sameDay(date, yesterday)) return 'Yesterday';
    return date.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  };

  const handleSaveEdit = async (messageId) => {
    try {
      setActionError('');
      await editMessage(messageId, editContent);
      setEditingMessageId(null);
      setEditContent('');
    } catch (error) {
      setActionError(error.message || 'Could not edit this message.');
    }
  };

  const handleDelete = async (messageId) => {
    if (!window.confirm('Delete this message?')) return;
    try {
      setActionError('');
      await deleteMessage(messageId);
    } catch (error) {
      setActionError(error.message || 'Could not delete this message.');
    }
  };

  const handleFavorite = async (messageId) => {
    try {
      setActionError('');
      await toggleFavoriteMessage(messageId);
    } catch (error) {
      setActionError(error.message || 'Could not update this favorite.');
    }
  };

  const handleReport = async (messageId) => {
    if (!window.confirm('Report this message as spam, phishing, or abusive?')) return;
    try {
      setActionError('');
      await reportMessage(messageId, 'Reported by user as harmful or spam');
      setRevealedSafetyMessages((prev) => ({ ...prev, [messageId]: false }));
    } catch (error) {
      setActionError(error.message || 'Could not report this message.');
    }
  };

  const handleTogglePin = async () => {
    setIsChatMenuOpen(false);
    try {
      setActionError('');
      await toggleConversationPin(selectedUser._id);
    } catch (error) {
      setActionError(error.message || 'Could not update pin status.');
    }
  };

  const handleClearHistory = async () => {
    setIsChatMenuOpen(false);
    if (!window.confirm(`Clear message history with ${selectedUser.fullName} for both participants? This cannot be undone.`)) return;
    try {
      setActionError('');
      await clearChatHistory(selectedUser._id);
    } catch (error) {
      setActionError(error.message || 'Could not clear this chat history.');
    }
  };

  const handleDeleteHistory = async () => {
    setIsChatMenuOpen(false);
    if (!window.confirm(`Delete message history with ${selectedUser.fullName} for both participants and remove this chat from your list? This cannot be undone.`)) return;
    try {
      setActionError('');
      await deleteConversationHistory(selectedUser._id);
    } catch (error) {
      setActionError(error.message || 'Could not delete this chat history.');
    }
  };

  const handleToggleBlock = async () => {
    const blocked = !selectedUser.isBlockedByMe;
    setIsChatMenuOpen(false);
    if (blocked && !window.confirm(`Block ${selectedUser.fullName}? Neither of you will be able to send messages.`)) return;
    try {
      setIsUpdatingBlock(true);
      setActionError('');
      await setUserBlocked(selectedUser._id, blocked);
    } catch (error) {
      setActionError(error.message || 'Could not update block status.');
    } finally {
      setIsUpdatingBlock(false);
    }
  };

  if (!selectedUser) return null;

  return (
    <main className="chat-area active-mobile">
      {/* Chat Top Header */}
      <header className="chat-header">
        <div className="chat-recipient-info">
          <button
            type="button"
            className="back-to-sidebar-btn"
            onClick={onBackToSidebar}
            title="Back to conversation list"
          >
            <ChevronLeft size={24} />
          </button>

          <div className="avatar-wrapper" style={{ width: 42, height: 42 }}>
            {selectedUser.isGroup ? <UsersRound size={22} /> : <img
              src={
                selectedUser.avatar ||
                `https://api.dicebear.com/7.x/notionists/svg?seed=${selectedUser.username}&backgroundColor=b6e3f4`
              }
              alt={selectedUser.fullName}
              className="avatar-img"
            />}
            {!selectedUser.isGroup && <span className={`status-badge ${isOnline ? 'online' : 'offline'}`} />}
          </div>

          <div>
            <div className="chat-recipient-name">
              <span>{selectedUser.fullName}</span>
            </div>
            <div className="chat-recipient-status">
              {currentUser?.displayPreference && currentUser.displayPreference !== 'original' && (
                <span className="codeswitch-active-pill" title={`Reading messages code-switched to: ${currentUser.displayPreference}`}>
                  <Languages size={11} /> {currentUser.displayPreference}
                </span>
              )}
              {!selectedUser.isGroup && <><span className={`status-dot ${isOnline ? 'online' : 'offline'}`} /><span>{isOnline ? 'Active now' : 'Offline'}</span></>}
              {selectedUser.isGroup && <span>{selectedUser.participants?.length || 0} members</span>}
              {!selectedUser.isGroup && selectedUser.bio && (
                <span style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>
                  • {selectedUser.bio}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="chat-header-actions">
          {((!selectedUser.isGroup && !selectedUser.isBlockedByMe && !selectedUser.hasBlockedMe) || selectedUser.isGroup) && (
            <>
              <button
                type="button"
                className="icon-btn"
                onClick={() => startCall(selectedUser, 'audio')}
                disabled={Boolean(call)}
                title={selectedUser.isGroup ? "Start group voice call" : "Start voice call"}
                aria-label={selectedUser.isGroup ? "Start group voice call" : "Start voice call"}
              >
                <Phone size={18} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => startCall(selectedUser, 'video')}
                disabled={Boolean(call)}
                title={selectedUser.isGroup ? "Start group video call" : "Start video call"}
                aria-label={selectedUser.isGroup ? "Start group video call" : "Start video call"}
              >
                <Video size={18} />
              </button>
            </>
          )}

          {/* Top-Right Conversation Action Menu */}
          <div className="chat-history-menu" ref={chatMenuRef}>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setIsChatMenuOpen((isOpen) => !isOpen)}
              title="Conversation actions"
              aria-label="Conversation actions"
              aria-expanded={isChatMenuOpen}
            >
              <MoreVertical size={19} />
            </button>
            {isChatMenuOpen && (
              <div className="chat-history-menu-panel" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsChatMenuOpen(false);
                    setIsScheduledModalOpen(true);
                    setScheduleError('');
                    if (currentScheduledMessages.length === 0) {
                      setIsCreatingSchedule(true);
                      if (!scheduleDate) setScheduleQuickPreset(30);
                    } else {
                      setIsCreatingSchedule(false);
                    }
                  }}
                >
                  <CalendarClock size={16} /> Scheduled messages {currentScheduledMessages.length > 0 ? `(${currentScheduledMessages.length})` : ''}
                </button>
                <button type="button" role="menuitem" onClick={handleTogglePin}>
                  {selectedUser.isPinned ? <PinOff size={16} /> : <Pin size={16} />} {selectedUser.isPinned ? 'Unpin conversation' : 'Pin conversation'}
                </button>
                <button type="button" role="menuitem" onClick={() => { setIsChatMenuOpen(false); handleClearHistory(); }}>
                  <Eraser size={16} /> Clear history
                </button>
                {!selectedUser.isGroup && (
                  <>
                    <button type="button" role="menuitem" className="danger" onClick={() => { setIsChatMenuOpen(false); handleDeleteHistory(); }}>
                      <Trash2 size={16} /> Delete history and remove chat
                    </button>
                    <button type="button" role="menuitem" className={selectedUser.isBlockedByMe ? '' : 'danger'} onClick={() => { setIsChatMenuOpen(false); handleToggleBlock(); }} disabled={isUpdatingBlock}>
                      <Ban size={16} /> {selectedUser.isBlockedByMe ? 'Unblock user' : 'Block user'}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {encryptionStatus !== 'ready' && (
        <>
          <div className="encryption-status-banner" role={encryptionStatus === 'error' ? 'alert' : 'status'}>
            {encryptionStatus === 'loading' ? 'Preparing this device’s encryption key…' : encryptionError}
          </div>
          {canResetEncryption && (
            <button
              type="button"
              className="btn-primary encryption-reset-button"
              onClick={handleResetEncryption}
              disabled={isResettingEncryption}
            >
              {isResettingEncryption ? 'Resetting encryption…' : 'Reset encryption on this device'}
            </button>
          )}
        </>
      )}

      {offlineNotice && <div className="offline-chat-notice" role="status">{offlineNotice}</div>}
      {actionError && (
        <div className="chat-action-error" role="alert">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError('')} aria-label="Dismiss error"><X size={15} /></button>
        </div>
      )}

      {/* Message Feed Container */}
      <div className="messages-container">
        {loadingMessages ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}>
            <div className="typing-dot" style={{ width: 10, height: 10, animation: 'RainSubtle 1s infinite' }} />
          </div>
        ) : messages.length === 0 ? (
          <div className="empty-list-box" style={{ margin: 'auto' }}>
            <p>No messages exchanged with {selectedUser.fullName.split(' ')[0]} yet.</p>

          </div>
        ) : (
          messages.map((msg, messageIndex) => {
            const senderId = String(msg.senderId?._id || msg.senderId);
            const isMe = senderId === currentUser?._id;
            const isFavorite = msg.favoritedBy?.some((userId) => userId === currentUser?._id);
            const previousMessage = messages[messageIndex - 1];
            const currentDate = new Date(msg.createdAt);
            const previousDate = previousMessage ? new Date(previousMessage.createdAt) : null;
            const startsNewDay = !previousDate || currentDate.toDateString() !== previousDate.toDateString();
            const messageSender = selectedUser.isGroup
              ? selectedUser.participants?.find((participant) => String(participant._id) === senderId)
              : null;
            const safetyCheck = msg.safetyAlert?.isFlagged
              ? msg.safetyAlert
              : (!isMe && msg.content && !msg.decryptionFailed ? analyzeMessageContent(msg.content) : null);
            const isFlaggedHarmful = Boolean(safetyCheck?.isFlagged || safetyCheck?.isHarmful);
            const isSafetyRevealed = Boolean(revealedSafetyMessages[msg._id]);
            return (
              <React.Fragment key={msg._id}>
                {startsNewDay && <div className="date-divider"><div className="date-divider-line" /><span className="date-divider-pill">{formatDateDivider(msg.createdAt)}</span></div>}
                <div className={`message-row ${isMe ? 'me' : 'them'} ${msg.messageType === 'call' ? 'call-event-row' : ''}`}>
                  {!isMe && msg.messageType !== 'call' && (
                    <div className="avatar-wrapper" style={{ width: 32, height: 32, alignSelf: 'flex-end' }}>
                      <img
                        src={selectedUser.isGroup
                          ? (msg.senderAvatar || messageSender?.avatar || `https://api.dicebear.com/7.x/notionists/svg?seed=${msg.senderName || senderId}`)
                          : (selectedUser.avatar || `https://api.dicebear.com/7.x/notionists/svg?seed=${selectedUser.username}`)}
                        alt={selectedUser.isGroup ? (msg.senderName || messageSender?.fullName || 'Group member') : selectedUser.fullName}
                        className="avatar-img"
                      />
                    </div>
                  )}

                  <div className="message-bubble-wrapper">
                    <div className={`message-bubble ${msg.messageType === 'call' ? 'call-event-bubble' : ''} ${msg.messageType === 'deleted' ? 'deleted-message-bubble' : ''} ${!isMe && isFlaggedHarmful && !isSafetyRevealed ? 'flagged-harmful-bubble' : ''}`}>
                      {msg.messageType === 'call' ? (
                        <><PhoneCall size={16} /><span>{isMe ? `Missed ${msg.callType} call` : `Missed ${msg.callType} call from ${selectedUser.fullName}`}</span></>
                      ) : msg.messageType === 'deleted' ? (
                        <span className="deleted-message-content">This message was deleted</span>
                      ) : <>
                        {selectedUser.isGroup && !isMe && <span className="group-message-author">{msg.senderName || messageSender?.fullName || 'Group member'}</span>}
                        {msg.replyTo && (
                          <div className="message-reply-preview">
                            <span>{String(msg.replyTo.senderId?._id || msg.replyTo.senderId) === currentUser?._id ? 'You' : selectedUser.fullName}</span>
                            <p>{msg.replyTo.messageType === 'image' ? 'Photo' : msg.replyTo.messageType === 'document' ? 'Document' : msg.replyTo.messageType === 'audio' ? 'Voice message' : msg.replyTo.content}</p>
                          </div>
                        )}
                        {editingMessageId === msg._id ? (
                          <div className="message-edit-form">
                            <textarea value={editContent} onChange={(event) => setEditContent(event.target.value)} autoFocus />
                            <button type="button" onClick={() => handleSaveEdit(msg._id)} disabled={!editContent.trim()}>Save</button>
                            <button type="button" onClick={() => setEditingMessageId(null)}>Cancel</button>
                          </div>
                        ) : msg.decryptionFailed ? (
                          <span className="decryption-warning">Unable to decrypt this message on this device.</span>
                        ) : !isMe && isFlaggedHarmful && !isSafetyRevealed ? (
                          <div className="message-safety-warning-card">
                            <div className="message-safety-badge">
                              <ShieldAlert size={15} className="safety-shield-icon" />
                              <span>{safetyCheck.label || 'Flagged as harmful or spam'}</span>
                            </div>
                            <p className="message-safety-reason">
                              {safetyCheck.reason || 'This message was automatically flagged for your safety.'}
                            </p>
                            <div className="message-safety-actions">
                              <button
                                type="button"
                                className="message-safety-reveal-btn"
                                onClick={() =>
                                  setRevealedSafetyMessages((prev) => ({
                                    ...prev,
                                    [msg._id]: true,
                                  }))
                                }
                              >
                                <Eye size={13} />
                                <span>Show message</span>
                              </button>
                              <button
                                type="button"
                                className="message-safety-report-btn"
                                onClick={() => handleReport(msg._id)}
                                title="Report message"
                              >
                                <Flag size={13} />
                                <span>Report</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            {!isMe && isFlaggedHarmful && isSafetyRevealed && (
                              <div className="message-safety-revealed-banner">
                                <div className="message-safety-badge-small">
                                  <ShieldAlert size={13} />
                                  <span>{safetyCheck.label || 'Flagged content'}</span>
                                </div>
                                <button
                                  type="button"
                                  className="message-safety-hide-btn"
                                  onClick={() =>
                                    setRevealedSafetyMessages((prev) => ({
                                      ...prev,
                                      [msg._id]: false,
                                    }))
                                  }
                                  title="Hide content again"
                                >
                                  <EyeOff size={12} />
                                  <span>Hide</span>
                                </button>
                              </div>
                            )}

                            {msg.messageType === 'image' ? (
                              <a href={msg.content} target="_blank" rel="noreferrer" className="message-image-link">
                                <img src={msg.content} alt="Shared image" className="message-image" />
                              </a>
                            ) : msg.messageType === 'document' ? (
                              <a href={msg.content} download={msg.attachmentName || 'shared-file'} className="message-document-link">
                                <FileText size={21} />
                                <span>{msg.attachmentName || 'Download document'}</span>
                              </a>
                            ) : msg.messageType === 'audio' ? (
                              <audio className="message-audio" controls preload="metadata" src={msg.content}>Voice message</audio>
                            ) : msg.messageType === 'poll' && msg.poll ? (
                              <PollCard
                                message={msg}
                                currentUserId={currentUser?._id}
                                onVote={(optionId) => votePoll(msg._id, optionId)}
                                onClose={() => closePoll(msg._id)}
                              />
                            ) : (
                              <div className="message-text-block">
                                <span>{shownOriginals[String(msg._id)] ? (msg.originalContent ?? msg.content) : msg.content}</span>
                                <div className="message-inline-tools">
                                  {msg.isTransliterated && msg.originalContent && msg.originalContent !== msg.content && (
                                    <button
                                      type="button"
                                      className={`show-original-btn ${shownOriginals[String(msg._id)] ? 'active' : ''}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const key = String(msg._id);
                                        setShownOriginals((prev) => ({
                                          ...prev,
                                          [key]: !prev[key],
                                        }));
                                      }}
                                      title={shownOriginals[String(msg._id)] ? 'Show converted text' : 'Show original text'}
                                      aria-label={shownOriginals[String(msg._id)] ? 'Show converted text' : 'Show original text'}
                                    >
                                      <RotateCcw size={12} />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className={`show-original-btn translate-inline-btn ${messageTranslations[String(msg._id)]?.open ? 'active' : ''}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleTranslateMessage(msg);
                                    }}
                                    title={messageTranslations[String(msg._id)]?.open ? 'Hide translation' : 'Translate message'}
                                    aria-label={messageTranslations[String(msg._id)]?.open ? 'Hide translation' : 'Translate message'}
                                  >
                                    <Languages size={12} />
                                  </button>
                                </div>

                                {messageTranslations[String(msg._id)]?.open && (
                                  <div className="message-translation-card" onClick={(e) => e.stopPropagation()}>
                                    <div className="message-translation-header">
                                      <span className="message-translation-badge">
                                        <Languages size={12} />
                                        Translated
                                      </span>
                                      <div className="message-translation-pills">
                                        {TRANSLATE_OPTIONS.map((opt) => (
                                          <button
                                            key={opt.value}
                                            type="button"
                                            className={`msg-lang-pill ${messageTranslations[String(msg._id)]?.lang === opt.value ? 'active' : ''
                                              }`}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleTranslateMessage(msg, opt.value);
                                            }}
                                          >
                                            {opt.label}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                    <div className="message-translation-body">
                                      {messageTranslations[String(msg._id)]?.loading
                                        ? 'Translating…'
                                        : messageTranslations[String(msg._id)]?.text}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </>}
                    </div>
                    {!['call', 'deleted'].includes(msg.messageType) && <div className="message-action-row">
                      <button type="button" onClick={() => setReplyTo(msg)} title="Reply" aria-label="Reply to message">
                        <Reply size={15} />
                      </button>
                      {!isMe && (
                        <button
                          type="button"
                          className={msg.safetyAlert?.reportedBy?.includes(currentUser?._id) ? 'favorited' : ''}
                          onClick={() => handleReport(msg._id)}
                          title={msg.safetyAlert?.reportedBy?.includes(currentUser?._id) ? 'Reported by you' : 'Report harmful or spam message'}
                          aria-label="Report message"
                        >
                          <Flag size={14} />
                        </button>
                      )}
                      {!['image', 'document', 'audio'].includes(msg.messageType) && !msg.decryptionFailed && (
                        <button
                          type="button"
                          onClick={() => handleTranslateMessage(msg)}
                          title="Translate message"
                          aria-label="Translate message"
                        >
                          <Languages size={14} />
                        </button>
                      )}
                      {isMe && !['image', 'document', 'audio'].includes(msg.messageType) && editingMessageId !== msg._id && (
                        <button
                          type="button"
                          onClick={() => { setEditingMessageId(msg._id); setEditContent(msg.originalContent || msg.content); }}
                          title="Edit message"
                          aria-label="Edit message"
                        >
                          <Pencil size={14} />
                        </button>
                      )}
                      {isMe && (
                        <button type="button" onClick={() => handleDelete(msg._id)} title="Delete message" aria-label="Delete message">
                          <Trash2 size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        className={isFavorite ? 'favorited' : ''}
                        onClick={() => handleFavorite(msg._id)}
                        title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                        aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                      >
                        <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} />
                      </button>
                    </div>}
                    <div className="message-meta">
                      <span>{formatMessageTime(msg.createdAt)}</span>
                      {msg.edited && <span>Edited</span>}
                      {isFavorite && <Star size={12} className="favorite-message-mark" fill="currentColor" />}
                      {isMe && (
                        <span>
                          {msg.read ? (
                            <CheckCheck size={14} className="check-icon read" title="Read" />
                          ) : (
                            <Check size={14} className="check-icon" title="Delivered" />
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}

        {/* Real-time Typing Bubble */}
        {isTyping && (
          <div className="message-row them">
            <div className="typing-bubble">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </div>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', alignSelf: 'center', marginLeft: '6px' }}>
              {selectedUser.fullName.split(' ')[0]} is typing...
            </span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Scheduled Messages Notice Bar */}
      {currentScheduledMessages.length > 0 && (
        <div className="scheduled-messages-bar">
          <div className="scheduled-bar-left">
            <Clock size={16} className="scheduled-bar-icon" />
            <span>
              <strong>{currentScheduledMessages.length}</strong> scheduled message{currentScheduledMessages.length > 1 ? 's' : ''} for this chat
            </span>
          </div>
          <button
            type="button"
            className="scheduled-bar-btn"
            onClick={() => {
              setIsScheduledModalOpen(true);
              setIsCreatingSchedule(false);
            }}
          >
            View
          </button>
        </div>
      )}

      {/* Message Input Box */}
      {encryptionStatus !== 'ready' ? (
        <div className="blocked-chat-notice" role="status">Messages are locked until end-to-end encryption is ready on this device.</div>
      ) : !selectedUser.isGroup && (selectedUser.isBlockedByMe || selectedUser.hasBlockedMe) ? (
        <div className="blocked-chat-notice" role="status">
          {selectedUser.isBlockedByMe ? 'You blocked this user. Unblock them to send messages.' : 'You cannot message this user.'}
        </div>
      ) : (
        <MessageInput replyTo={replyTo} onClearReply={() => setReplyTo(null)} />
      )}

      {/* Scheduled Messages Centered Modal */}
      {isScheduledModalOpen && createPortal(
        <div className="camera-modal-backdrop" onClick={() => setIsScheduledModalOpen(false)}>
          <div className="schedule-modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="scheduled-modal-title">
            <div className="schedule-modal-header">
              <div className="schedule-modal-title" id="scheduled-modal-title">
                <CalendarClock size={20} className="schedule-title-icon" />
                <span>Scheduled Messages ({currentScheduledMessages.length})</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ fontSize: '0.76rem', padding: '0.25rem 0.65rem' }}
                  onClick={() => {
                    setIsCreatingSchedule((prev) => !prev);
                    if (!scheduleDate) setScheduleQuickPreset(30);
                    setScheduleError('');
                  }}
                >
                  {isCreatingSchedule ? 'View list' : '+ Schedule message'}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    setIsScheduledModalOpen(false);
                    setIsCreatingSchedule(false);
                  }}
                  title="Close"
                  aria-label="Close scheduled messages"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="schedule-modal-body">
              {isCreatingSchedule ? (
                <form onSubmit={handleScheduleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                  <div className="poll-field-group">
                    <label htmlFor="modal-schedule-input" className="schedule-section-label">
                      Message Content:
                    </label>
                    <textarea
                      id="modal-schedule-input"
                      className="schedule-datetime-input"
                      rows={3}
                      placeholder="Write message to send later..."
                      value={scheduleText}
                      onChange={(e) => {
                        setScheduleText(e.target.value);
                        setScheduleError('');
                      }}
                      autoFocus
                    />
                  </div>

                  <div className="schedule-presets-section">
                    <span className="schedule-section-label">Quick Presets:</span>
                    <div className="schedule-preset-chips">
                      <button type="button" className="schedule-chip" onClick={() => setScheduleQuickPreset(1)}>
                        In 1 min
                      </button>
                      <button type="button" className="schedule-chip" onClick={() => setScheduleQuickPreset(5)}>
                        In 5 mins
                      </button>
                      <button type="button" className="schedule-chip" onClick={() => setScheduleQuickPreset(15)}>
                        In 15 mins
                      </button>
                      <button type="button" className="schedule-chip" onClick={() => setScheduleQuickPreset(30)}>
                        In 30 mins
                      </button>
                      <button type="button" className="schedule-chip" onClick={() => setScheduleQuickPreset(60)}>
                        In 1 hour
                      </button>
                      <button type="button" className="schedule-chip" onClick={() => setScheduleQuickPreset(180)}>
                        In 3 hours
                      </button>
                      <button type="button" className="schedule-chip" onClick={() => setScheduleTomorrowMorning()}>
                        Tomorrow 9 AM
                      </button>
                    </div>
                  </div>

                  <div className="schedule-custom-section">
                    <label htmlFor="modal-schedule-datetime" className="schedule-section-label">
                      Pick Date & Time:
                    </label>
                    <input
                      id="modal-schedule-datetime"
                      type="datetime-local"
                      className="schedule-datetime-input"
                      value={scheduleDate}
                      onChange={(e) => {
                        setScheduleDate(e.target.value);
                        setScheduleError('');
                      }}
                    />
                  </div>

                  {scheduleError && (
                    <div className="schedule-error-banner">{scheduleError}</div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.3rem' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setIsCreatingSchedule(false)}
                      disabled={scheduleSubmitting}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={scheduleSubmitting || !scheduleText.trim()}
                    >
                      {scheduleSubmitting ? 'Scheduling...' : 'Schedule Send'}
                    </button>
                  </div>
                </form>
              ) : currentScheduledMessages.length === 0 ? (
                <div className="schedule-empty-state">
                  <CalendarClock size={36} />
                  <p>No scheduled messages for this conversation.</p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ fontSize: '0.8rem', marginTop: '0.5rem' }}
                    onClick={() => {
                      setIsCreatingSchedule(true);
                      if (!scheduleDate) setScheduleQuickPreset(30);
                    }}
                  >
                    + Schedule your first message
                  </button>
                </div>
              ) : (
                <div className="scheduled-items-list">
                  {currentScheduledMessages.map((msg) => (
                    <div key={msg._id} className="scheduled-item-card">
                      <div className="scheduled-item-main">
                        {msg.messageType === 'image' ? (
                          <div className="scheduled-item-media">
                            <img src={msg.content} alt="Scheduled photo" className="scheduled-thumb" />
                            <span>Photo attachment</span>
                          </div>
                        ) : msg.messageType === 'document' ? (
                          <div className="scheduled-item-media">
                            <FileText size={18} />
                            <span>{msg.attachmentName || 'Document'}</span>
                          </div>
                        ) : (
                          <p className="scheduled-item-text">{msg.content}</p>
                        )}
                        <div className="scheduled-item-meta">
                          <CalendarClock size={13} />
                          <span>
                            Sends {new Date(msg.scheduledFor).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                      <div className="scheduled-item-actions">
                        <button
                          type="button"
                          className="scheduled-action-btn send-now"
                          onClick={async () => {
                            try {
                              const remainingCount = currentScheduledMessages.length - 1;
                              await sendScheduledMessageNow(msg._id);
                              if (remainingCount <= 0) {
                                setIsScheduledModalOpen(false);
                              }
                            } catch (err) {
                              setScheduleError(err.message || 'Failed to send message immediately.');
                            }
                          }}
                          title="Send immediately"
                        >
                          <Send size={14} />
                          <span>Send now</span>
                        </button>
                        <button
                          type="button"
                          className="scheduled-action-btn cancel-btn"
                          onClick={async () => {
                            try {
                              await cancelScheduledMessage(msg._id);
                            } catch (err) {
                              setScheduleError(err.message || 'Failed to cancel scheduled message.');
                            }
                          }}
                          title="Cancel scheduled message"
                        >
                          <Trash2 size={14} />
                          <span>Cancel</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </main>
  );
};
