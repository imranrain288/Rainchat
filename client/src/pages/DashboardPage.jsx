import React, { useEffect, useState, useRef } from 'react';
import { Bell, RefreshCw, Sparkles, X } from 'lucide-react';
import { useChat } from '../context/ChatContext';
import { useSocket } from '../context/SocketContext';
import { Sidebar } from '../components/Sidebar';
import { ChatWindow } from '../components/ChatWindow';
import { EmptyChat } from '../components/EmptyChat';
import { CallOverlay } from '../components/CallOverlay';
import { getChatThemeById, getSavedChatThemeId } from '../services/chatTheme.service';
import {
    checkForAppUpdate,
    acknowledgeAppUpdate,
    applyAppUpdate,
    notifyBrowserOfAppUpdate,
} from '../services/appUpdate.service';

export const DashboardPage = () => {
    const { selectedUser, setSelectedUser, messageNotification, dismissMessageNotification } = useChat();
    const { socket } = useSocket();
    const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(true);
    const [appUpdateNotice, setAppUpdateNotice] = useState(null);
    const lastNotifiedUpdateVersionRef = useRef('');
    const themeOptions = ['midnight', 'light', 'ocean', 'forest', 'rose', 'lavender'];
    const [theme, setTheme] = useState(() => {
        const savedTheme = localStorage.getItem('theme');
        return themeOptions.includes(savedTheme) ? savedTheme : 'midnight';
    });
    const [activeChatThemeId, setActiveChatThemeId] = useState(
        () => getSavedChatThemeId(selectedUser?._id)
    );
    const activeChatTheme = getChatThemeById(activeChatThemeId);

    useEffect(() => {
        document.documentElement.dataset.theme = theme;
        localStorage.setItem('theme', theme);
    }, [theme]);

    useEffect(() => {
        setActiveChatThemeId(getSavedChatThemeId(selectedUser?._id));
    }, [selectedUser?._id]);

    useEffect(() => {
        if (activeChatTheme?.light?.bg) {
            document.documentElement.style.setProperty('--chat-light-bg', activeChatTheme.light.bg);
        }
    }, [activeChatTheme]);

    useEffect(() => {
        const handleThemeChange = (event) => {
            const nextThemeId = event?.detail?.themeId || getSavedChatThemeId(selectedUser?._id);
            setActiveChatThemeId(nextThemeId);
        };
        window.addEventListener('conversa-chat-theme-change', handleThemeChange);
        return () => window.removeEventListener('conversa-chat-theme-change', handleThemeChange);
    }, [selectedUser?._id]);

    // Keep browser top toolbar matched to the header theme, while matching the bottom edge to the active view
    useEffect(() => {
        const isShowingChat = Boolean(selectedUser) && !isMobileSidebarOpen;
        const headerBarColor = theme === 'light' ? '#ffffff' : theme === 'ocean' ? '#082f49' : theme === 'forest' ? '#12372a' : theme === 'rose' ? '#4a1d32' : theme === 'lavender' ? '#30234e' : '#101522';
        let bottomSurfaceColor;
        if (theme === 'light') {
            bottomSurfaceColor = isShowingChat ? (activeChatTheme.light.bg || '#E5D3AF') : '#ffffff';
        } else {
            bottomSurfaceColor = isShowingChat
                ? (activeChatTheme.id !== 'default' ? activeChatTheme.dark.bg : 'var(--bg-primary)')
                : 'var(--bg-secondary)';
        }

        document.documentElement.style.backgroundColor = bottomSurfaceColor;
        document.body.style.backgroundColor = bottomSurfaceColor;

        let themeMeta = document.querySelector('meta[name="theme-color"]');
        if (!themeMeta) {
            themeMeta = document.createElement('meta');
            themeMeta.setAttribute('name', 'theme-color');
            document.head.appendChild(themeMeta);
        }
        themeMeta.setAttribute('content', headerBarColor);

        return () => {
            document.documentElement.style.backgroundColor = '';
            document.body.style.backgroundColor = '';
        };
    }, [theme, selectedUser, isMobileSidebarOpen, activeChatTheme]);

    useEffect(() => {
        const handleAndroidBack = () => {
            if (selectedUser || !isMobileSidebarOpen) {
                handleBackToSidebar();
                return true;
            }
            return false;
        };

        window.onAndroidBackButton = handleAndroidBack;

        const handleDocBack = (e) => {
            if (handleAndroidBack()) {
                e.preventDefault();
                e.stopPropagation();
            }
        };
        document.addEventListener('backbutton', handleDocBack);

        return () => {
            delete window.onAndroidBackButton;
            document.removeEventListener('backbutton', handleDocBack);
        };
    }, [selectedUser, isMobileSidebarOpen]);

    useEffect(() => {
        const announceUpdate = (info) => {
            if (!info?.version) return;
            if (lastNotifiedUpdateVersionRef.current === info.version) return;
            lastNotifiedUpdateVersionRef.current = info.version;
            setAppUpdateNotice(info);
            notifyBrowserOfAppUpdate(info, () => applyAppUpdate(info));
        };

        const runCheck = () => {
            checkForAppUpdate().then((info) => {
                if (info) announceUpdate(info);
            });
        };

        runCheck();
        const pollTimer = setInterval(runCheck, 5 * 60 * 1000);
        window.addEventListener('online', runCheck);
        window.addEventListener('focus', runCheck);

        const handleSocketAppUpdate = (payload) => {
            if (!payload?.version) return;
            announceUpdate({
                version: String(payload.version),
                message: payload.message || 'Conversa has been updated with new features!',
                source: 'server',
            });
        };
        socket?.on('appUpdated', handleSocketAppUpdate);

        let swReg = null;
        const handleSwUpdateFound = () => {
            const installing = swReg?.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
                if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                    announceUpdate({
                        version: `sw-${Date.now()}`,
                        message: 'A new version of Conversa is ready. Tap Update Now to refresh.',
                        source: 'web',
                    });
                }
            });
        };

        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.getRegistration().then((reg) => {
                if (!reg) return;
                swReg = reg;
                reg.addEventListener('updatefound', handleSwUpdateFound);
            }).catch(() => {});
        }

        return () => {
            clearInterval(pollTimer);
            window.removeEventListener('online', runCheck);
            window.removeEventListener('focus', runCheck);
            socket?.off('appUpdated', handleSocketAppUpdate);
            swReg?.removeEventListener?.('updatefound', handleSwUpdateFound);
        };
    }, [socket]);

    const handleSelectUser = (user) => {
        setSelectedUser(user);
        setIsMobileSidebarOpen(false);
    };

    const handleBackToSidebar = () => {
        setIsMobileSidebarOpen(true);
        setSelectedUser(null);
    };

    return (
        <div className="dashboard-container">
            {appUpdateNotice && (
                <div className="app-update-toast" role="status" aria-live="polite">
                    <span className="app-update-toast-icon">
                        <Sparkles size={16} />
                    </span>
                    <div className="app-update-toast-text">
                        <strong>Conversa Updated</strong>
                        <span>{appUpdateNotice.message}</span>
                    </div>
                    <button
                        type="button"
                        className="app-update-toast-action"
                        onClick={() => applyAppUpdate(appUpdateNotice)}
                    >
                        <RefreshCw size={13} />
                        <span>Update</span>
                    </button>
                    <button
                        type="button"
                        className="message-notification-close"
                        onClick={() => {
                            acknowledgeAppUpdate(appUpdateNotice);
                            setAppUpdateNotice(null);
                        }}
                        aria-label="Dismiss update notification"
                    >
                        <X size={15} />
                    </button>
                </div>
            )}
            {messageNotification && (
                <div className="message-notification-toast" role="status" aria-live="polite">
                    <button
                        type="button"
                        className="message-notification-body"
                        onClick={() => {
                            if (messageNotification.conversation) {
                                handleSelectUser(messageNotification.conversation);
                            }
                            dismissMessageNotification();
                        }}
                    >
                        <span className="message-notification-icon">
                            <Bell size={16} />
                        </span>
                        <span className="message-notification-text">
                            <strong>{messageNotification.title}</strong>
                            <span>{messageNotification.body}</span>
                        </span>
                    </button>
                    <button
                        type="button"
                        className="message-notification-close"
                        onClick={dismissMessageNotification}
                        aria-label="Dismiss notification"
                    >
                        <X size={15} />
                    </button>
                </div>
            )}
            {/* Sidebar with registered user conversation list */}
            <Sidebar
                isMobileOpen={isMobileSidebarOpen || !selectedUser}
                onSelectUser={handleSelectUser}
                theme={theme}
                onSelectTheme={setTheme}
            />

            {/* Main Chat Area or Welcome Screen */}
            {selectedUser ? (
                <ChatWindow onBackToSidebar={handleBackToSidebar} />
            ) : (
                <EmptyChat />
            )}
            <CallOverlay />
        </div>
    );
};
