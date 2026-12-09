import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { useChat } from '../context/ChatContext';
import { Sidebar } from '../components/Sidebar';
import { ChatWindow } from '../components/ChatWindow';
import { EmptyChat } from '../components/EmptyChat';
import { CallOverlay } from '../components/CallOverlay';
import { getChatThemeById, getSavedChatThemeId } from '../services/chatTheme.service';

export const DashboardPage = () => {
    const { selectedUser, setSelectedUser } = useChat();
    const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(true);
    const themeOptions = ['midnight', 'light', 'ocean', 'forest', 'rose', 'lavender'];
    const [theme, setTheme] = useState(() => {
        const savedTheme = localStorage.getItem('theme');
        return themeOptions.includes(savedTheme) ? savedTheme : 'midnight';
    });
    const [activeChatThemeId, setActiveChatThemeId] = useState(
        () => getSavedChatThemeId(selectedUser?._id)
    );
    const activeChatTheme = getChatThemeById(activeChatThemeId);
    const [isOffline, setIsOffline] = useState(
        () => typeof navigator !== 'undefined' && navigator.onLine === false
    );

    useEffect(() => {
        const handleOffline = () => setIsOffline(true);
        const handleOnline = () => setIsOffline(false);
        window.addEventListener('offline', handleOffline);
        window.addEventListener('online', handleOnline);
        return () => {
            window.removeEventListener('offline', handleOffline);
            window.removeEventListener('online', handleOnline);
        };
    }, []);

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
            {isOffline && (
                <div className="app-offline-pill" role="status" aria-live="polite">
                    <WifiOff size={13} />
                    <span>Offline mode — showing saved chats</span>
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
