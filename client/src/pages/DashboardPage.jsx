import React, { useEffect, useState } from 'react';
import { useChat } from '../context/ChatContext';
import { Sidebar } from '../components/Sidebar';
import { ChatWindow } from '../components/ChatWindow';
import { EmptyChat } from '../components/EmptyChat';
import { CallOverlay } from '../components/CallOverlay';

export const DashboardPage = () => {
    const { selectedUser, setSelectedUser } = useChat();
    const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(true);
    const [theme, setTheme] = useState(() => (
        localStorage.getItem('theme') === 'light' ? 'light' : 'dark'
    ));
    const [chatLightBg, setChatLightBg] = useState(
        () => localStorage.getItem('conversa_light_chat_bg') || '#E5D3AF'
    );

    useEffect(() => {
        document.documentElement.dataset.theme = theme;
        localStorage.setItem('theme', theme);
    }, [theme]);

    useEffect(() => {
        if (chatLightBg) {
            document.documentElement.style.setProperty('--chat-light-bg', chatLightBg);
        }
    }, [chatLightBg]);

    useEffect(() => {
        const handleBgChange = (event) => {
            const nextBg = event?.detail || localStorage.getItem('conversa_light_chat_bg') || '#E5D3AF';
            setChatLightBg(nextBg);
        };
        window.addEventListener('conversa-chat-bg-change', handleBgChange);
        return () => window.removeEventListener('conversa-chat-bg-change', handleBgChange);
    }, []);

    // Sync browser chrome / mobile bottom navigation bar color with the active screen & theme
    useEffect(() => {
        const isShowingChat = Boolean(selectedUser) && !isMobileSidebarOpen;
        let surfaceColor;
        if (theme === 'light') {
            surfaceColor = isShowingChat ? (chatLightBg || '#E5D3AF') : '#ffffff';
        } else {
            surfaceColor = isShowingChat ? '#0a0d14' : '#101522';
        }

        document.documentElement.style.backgroundColor = surfaceColor;
        document.body.style.backgroundColor = surfaceColor;

        let themeMeta = document.querySelector('meta[name="theme-color"]');
        if (!themeMeta) {
            themeMeta = document.createElement('meta');
            themeMeta.setAttribute('name', 'theme-color');
            document.head.appendChild(themeMeta);
        }
        themeMeta.setAttribute('content', surfaceColor);

        return () => {
            document.documentElement.style.backgroundColor = '';
            document.body.style.backgroundColor = '';
        };
    }, [theme, selectedUser, isMobileSidebarOpen, chatLightBg]);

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
            {/* Sidebar with registered user conversation list */}
            <Sidebar
                isMobileOpen={isMobileSidebarOpen || !selectedUser}
                onSelectUser={handleSelectUser}
                theme={theme}
                onToggleTheme={() => setTheme((currentTheme) => currentTheme === 'dark' ? 'light' : 'dark')}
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
