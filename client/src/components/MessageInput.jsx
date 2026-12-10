import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useChat } from '../context/ChatContext';
import { useAuth } from '../context/AuthContext';
import { Send, Smile, Paperclip, X, FileText, Mic, Camera, CircleStop, Languages, RotateCcw, Check, Package, Share2, Image as ImageIcon } from 'lucide-react';
import { api } from '../services/api';
import { convert } from '../services/transliteration/index.js';
import { acquireCameraStream } from '../services/cameraZoom.service';
import {
    MAX_APP_PACKAGE_BYTES,
    isAppPackageFile,
    getFileExtension,
    formatFileSize,
    encodeAppAttachmentContent,
    shareAppAttachment,
} from '../services/appShare.service';

const EMOJI_CATEGORIES = {
    avatars: {
        label: 'Avatars & Roles',
        icon: '🧑‍💻',
        emojis: [
            '🧑‍💻', '👨‍💻', '👩‍💻', '🧑‍🔬', '👨‍🔬', '👩‍🔬', '🧑‍🎨', '👨‍🎨', '👩‍🎨', '🧑‍🚀', '👨‍🚀', '👩‍🚀',
            '🧑‍🍳', '👨‍🍳', '👩‍🍳', '🧑‍🏫', '👨‍🏫', '👩‍🏫', '🧑‍🎓', '👨‍🎓', '👩‍🎓', '🧑‍⚕️', '👨‍⚕️', '👩‍⚕️',
            '🥷', '🕵️‍♂️', '🕵️‍♀️', '👮‍♂️', '👮‍♀️', '👷‍♂️', '👷‍♀️', '🤴', '👸', '🦸‍♂️', '🦸‍♀️', '🦹‍♂️',
            '🦹‍♀️', '🧙‍♂️', '🧙‍♀️', '🧚‍♂️', '🧚‍♀️', '🧛‍♂️', '🧛‍♀️', '🧜‍♂️', '🧜‍♀️', '🧝‍♂️', '🧝‍♀️', '🧞‍♂️',
            '🧞‍♀️', '🧟‍♂️', '🧟‍♀️', '👶', '🧒', '👦', '👧', '🧑', '👱', '👨', '🧔', '👩',
            '🧓', '👴', '👵', '👼', '🎅', '🤶', '🕺', '💃', '🏃', '🧗', '🧘'
        ],
    },
    faces: {
        label: 'Smiles & Expressions',
        icon: '😀',
        emojis: [
            '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂', '🙃', '🫠', '😉', '😊', '😇',
            '🥰', '😍', '🤩', '😘', '😗', '😚', '😋', '😛', '😜', '🤪', '😝', '🤑', '🤗', '🫣',
            '🤫', '🤔', '🫡', '🤐', '🤨', '😐', '😑', '😶', '🫥', '😏', '😒', '🙄', '😬', '🤥',
            '😌', '😔', '😪', '🤤', '😴', '😷', '🤒', '🤕', '🤢', '🤮', '🤧', '🥵', '🥶', '🥴',
            '😵', '🤯', '🤠', '🥳', '🥸', '😎', '🤓', '🧐', '😕', '😟', '🙁', '😮', '😯', '😲',
            '😳', '🥺', '🥹', '😦', '😧', '😨', '😰', '😥', '😢', '😭', '😱', '😖', '😣', '😞',
            '😓', '😩', '😫', '🥱', '😤', '😡', '😠', '🤬', '😈', '👿', '💀', '☠️', '💩', '🤡',
            '👹', '👺', '👻', '👽', '👾', '🤖'
        ],
    },
    gestures: {
        label: 'Gestures & Hands',
        icon: '👋',
        emojis: [
            '👋', '🤚', '🖐️', '✋', '🖖', '🫱', '🫲', '🫳', '🫴', '👌', '🤌', '🤏', '✌️', '🤞',
            '🫰', '🤟', '🤘', '🤙', '👈', '👉', '👆', '👇', '☝️', '🫵', '👍', '👎', '✊', '👊',
            '🤛', '🤜', '👏', '🙌', '🫶', '👐', '🤲', '🤝', '🙏', '✍️', '💅', '🤳', '💪', '🦾'
        ],
    },
    hearts: {
        label: 'Hearts & Love',
        icon: '❤️',
        emojis: [
            '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔', '❤️‍🔥', '❤️‍🩹', '❣️', '💕',
            '💞', '💓', '💗', '💖', '💘', '💝', '💟', '💋', '💌', '💐', '🌹', '🥀', '🌺', '🌸', '💮'
        ],
    },
    vibes: {
        label: 'Vibes & Fun',
        icon: '🔥',
        emojis: [
            '🔥', '🚀', '✨', '⭐', '🌟', '💫', '💥', '💯', '🎉', '🎊', '🎈', '🎁', '🏆', '🥇',
            '🎯', '💡', '💻', '📱', '☕', '🍕', '🍔', '🍟', '🍻', '🥂', '🍾', '🍩', '🍦', '🍿',
            '🎮', '🎧', '🎵', '🎶', '🕶️', '👑', '💎'
        ],
    },
};

const MAX_ATTACHMENT_SIZE = 8 * 1024 * 1024;
const MAX_RECORDING_MS = 120_000;
const ALLOWED_DOCUMENT_TYPES = [
    'application/pdf',
    'text/plain',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

export const MessageInput = ({ replyTo, onClearReply }) => {
    const { sendMessage, sendTypingStatus, selectedUser } = useChat();
    const { user } = useAuth();
    const [content, setContent] = useState('');
    const [imageFile, setImageFile] = useState(null);
    const [imagePreview, setImagePreview] = useState('');
    const [imageError, setImageError] = useState('');
    const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
    const [isAttachMenuOpen, setIsAttachMenuOpen] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [shareStatusMsg, setShareStatusMsg] = useState('');
    const [activeEmojiCat, setActiveEmojiCat] = useState('avatars');
    const [sending, setSending] = useState(false);
    const [isRecording, setIsRecording] = useState(false);
    const [isCameraOpen, setIsCameraOpen] = useState(false);
    const [translatingDraft, setTranslatingDraft] = useState(false);
    const [draftOriginal, setDraftOriginal] = useState('');
    const [draftTranslated, setDraftTranslated] = useState('');
    const [isShowingOriginal, setIsShowingOriginal] = useState(false);
    const [currentDraftLang, setCurrentDraftLang] = useState('');

    const textareaRef = useRef(null);
    const formRef = useRef(null);
    const fileInputRef = useRef(null);
    const appFileInputRef = useRef(null);
    const attachMenuRef = useRef(null);
    const emojiPickerRef = useRef(null);
    const typingTimeoutRef = useRef(null);
    const recorderRef = useRef(null);
    const cameraStreamRef = useRef(null);
    const cameraVideoRef = useRef(null);
    const recordingTimeoutRef = useRef(null);
    const cancelRecordingRef = useRef(false);
    const previousConversationIdRef = useRef(selectedUser?._id);

    useEffect(() => () => {
        if (imagePreview) URL.revokeObjectURL(imagePreview);
    }, [imagePreview]);

    useEffect(() => {
        if (!isEmojiPickerOpen) return;
        const handleOutsideClick = (event) => {
            if (
                emojiPickerRef.current &&
                !emojiPickerRef.current.contains(event.target) &&
                !event.target.closest('.emoji-toggle-btn')
            ) {
                setIsEmojiPickerOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutsideClick);
        return () => document.removeEventListener('mousedown', handleOutsideClick);
    }, [isEmojiPickerOpen]);

    useEffect(() => {
        if (!isAttachMenuOpen) return undefined;
        const handleOutsideClick = (event) => {
            if (attachMenuRef.current && !attachMenuRef.current.contains(event.target)) {
                setIsAttachMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutsideClick);
        document.addEventListener('touchstart', handleOutsideClick);
        return () => {
            document.removeEventListener('mousedown', handleOutsideClick);
            document.removeEventListener('touchstart', handleOutsideClick);
        };
    }, [isAttachMenuOpen]);

    useEffect(() => {
        if (isCameraOpen && cameraVideoRef.current && cameraStreamRef.current) {
            cameraVideoRef.current.srcObject = cameraStreamRef.current;
        }
    }, [isCameraOpen]);

    useEffect(() => () => {
        cancelRecordingRef.current = true;
        cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
        if (recordingTimeoutRef.current) clearTimeout(recordingTimeoutRef.current);
        if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    }, []);

    useEffect(() => {
        if (previousConversationIdRef.current === selectedUser?._id) return;
        previousConversationIdRef.current = selectedUser?._id;
        cancelRecordingRef.current = true;
        if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
        cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
        cameraStreamRef.current = null;
        setIsCameraOpen(false);
        setImageFile(null);
        setImagePreview('');
        setContent('');
        setDraftOriginal('');
        setDraftTranslated('');
        setIsShowingOriginal(false);
        setCurrentDraftLang('');
        setImageError('');
    }, [selectedUser?._id]);

    const stopCamera = () => {
        cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
        cameraStreamRef.current = null;
        setIsCameraOpen(false);
    };

    const openCamera = async () => {
        setImageError('');
        try {
            cameraStreamRef.current = await acquireCameraStream({
                facingMode: 'environment',
                audio: false,
            });
            setIsCameraOpen(true);
        } catch (error) {
            setImageError(error.name === 'NotAllowedError' ? 'Allow camera access to capture a photo.' : 'Could not open the camera on this device.');
        }
    };

    const capturePhoto = () => {
        const video = cameraVideoRef.current;
        if (!video?.videoWidth || !video?.videoHeight) {
            setImageError('The camera is not ready yet.');
            return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
            if (!blob) {
                setImageError('Could not capture a photo.');
                return;
            }
            const photo = new File([blob], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' });
            setImageFile(photo);
            setImagePreview(URL.createObjectURL(photo));
            setImageError('');
            stopCamera();
        }, 'image/jpeg', 0.9);
    };

    const startVoiceRecording = async () => {
        if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
            setImageError('Voice recording is not supported by this browser.');
            return;
        }
        setImageError('');
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const mimeType = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4']
                .find((type) => MediaRecorder.isTypeSupported?.(type));
            const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
            const chunks = [];
            cancelRecordingRef.current = false;
            recorderRef.current = recorder;
            recorder.ondataavailable = (event) => {
                if (event.data.size) chunks.push(event.data);
            };
            recorder.onerror = () => setImageError('Recording failed. Check your microphone and try again.');
            recorder.onstop = async () => {
                stream.getTracks().forEach((track) => track.stop());
                if (recordingTimeoutRef.current) clearTimeout(recordingTimeoutRef.current);
                setIsRecording(false);
                if (cancelRecordingRef.current) return;
                const audioBlob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
                if (!audioBlob.size) return;
                if (audioBlob.size > MAX_ATTACHMENT_SIZE) {
                    setImageError('Voice messages must be 8 MB or smaller.');
                    return;
                }
                try {
                    setSending(true);
                    const audioData = await new Promise((resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = () => resolve(reader.result);
                        reader.onerror = () => reject(new Error('Could not read the voice recording.'));
                        reader.readAsDataURL(audioBlob);
                    });
                    await sendMessage(audioData, 'audio', replyTo, 'Voice message');
                    onClearReply?.();
                } catch (error) {
                    setImageError(error.message || 'Could not send the voice message.');
                } finally {
                    setSending(false);
                }
            };
            recorder.start();
            setIsRecording(true);
            recordingTimeoutRef.current = setTimeout(() => {
                if (recorder.state === 'recording') recorder.stop();
            }, MAX_RECORDING_MS);
        } catch (error) {
            setImageError(error.name === 'NotAllowedError' ? 'Allow microphone access to record a voice message.' : 'Could not start microphone recording.');
        }
    };

    const stopVoiceRecording = () => {
        if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    };

    // Auto-resize textarea height
    useEffect(() => {
        if (textareaRef.current) {
            textareaRef.current.style.height = 'auto';
            textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`;
        }
    }, [content]);

    // Handle typing debounce
    const handleInputChange = (e) => {
        const val = e.target.value;
        setContent(val);

        if (draftOriginal && val !== draftOriginal && val !== draftTranslated) {
            setDraftOriginal('');
            setDraftTranslated('');
            setIsShowingOriginal(false);
            setCurrentDraftLang('');
        }

        // Emit typing indicator
        sendTypingStatus(true);
        if (typingTimeoutRef.current) {
            clearTimeout(typingTimeoutRef.current);
        }
        typingTimeoutRef.current = setTimeout(() => {
            sendTypingStatus(false);
        }, 1500);
    };

    const TRANSLATE_CYCLE = ['english', 'nepali', 'hindi', 'devanagari', 'roman'];
    const COMPOSER_LANG_OPTIONS = [
        { value: 'english', label: 'English' },
        { value: 'nepali', label: 'नेपाली' },
        { value: 'hindi', label: 'हिन्दी' },
        { value: 'devanagari', label: 'देवनागरी' },
        { value: 'roman', label: 'Roman' },
    ];

    const handleTranslateDraft = async (explicitTarget) => {
        const requestedTarget = typeof explicitTarget === 'string' ? explicitTarget : '';
        const textToTranslate = draftOriginal || content.trim();
        if (!textToTranslate || translatingDraft) return;

        let nextTarget = 'english';
        if (requestedTarget) {
            nextTarget = requestedTarget;
        } else if (!currentDraftLang) {
            if (user?.displayPreference && user.displayPreference !== 'original') {
                nextTarget = user.displayPreference;
            } else {
                // If text already has Devanagari script, default to English;
                // if written in Roman/English, default to Nepali
                nextTarget = /[\u0900-\u097F]/.test(textToTranslate) ? 'english' : 'nepali';
            }
        } else {
            const currentIndex = TRANSLATE_CYCLE.indexOf(currentDraftLang);
            nextTarget = TRANSLATE_CYCLE[(currentIndex + 1) % TRANSLATE_CYCLE.length];
        }

        try {
            setTranslatingDraft(true);
            setImageError('');
            let res = await api.translateText(textToTranslate, nextTarget);
            let translated = res?.result?.content ?? res?.translatedText ?? res?.text;

            // If the translated output is identical to the source text (e.g. English -> English)
            // and this is the initial automatic translation, automatically advance to the contrasting target
            if (!requestedTarget && !currentDraftLang && translated === textToTranslate) {
                const alternateTarget = nextTarget === 'english' ? 'nepali' : 'english';
                const nextRes = await api.translateText(textToTranslate, alternateTarget);
                const altTranslated = nextRes?.result?.content ?? nextRes?.translatedText ?? nextRes?.text;
                if (altTranslated && altTranslated !== textToTranslate) {
                    nextTarget = alternateTarget;
                    translated = altTranslated;
                }
            }

            if (typeof translated === 'string') {
                if (!draftOriginal) {
                    setDraftOriginal(textToTranslate);
                }
                setDraftTranslated(translated);
                setContent(translated);
                setIsShowingOriginal(false);
                setCurrentDraftLang(nextTarget);
            }
        } catch (err) {
            console.warn('Draft translation error, using local fallback:', err);
            const fallbackText = convert(textToTranslate, nextTarget)?.text || textToTranslate;
            if (!draftOriginal) {
                setDraftOriginal(textToTranslate);
            }
            setDraftTranslated(fallbackText);
            setContent(fallbackText);
            setIsShowingOriginal(false);
            setCurrentDraftLang(nextTarget);
        } finally {
            setTranslatingDraft(false);
            textareaRef.current?.focus();
        }
    };

    const handleToggleShowOriginal = () => {
        if (!draftOriginal) return;
        if (isShowingOriginal) {
            setContent(draftTranslated || draftOriginal);
            setIsShowingOriginal(false);
        } else {
            setContent(draftOriginal);
            setIsShowingOriginal(true);
        }
        textareaRef.current?.focus();
    };

    const handleSubmit = async (e) => {
        if (e) e.preventDefault();
        const textToSend = content.trim();
        if ((!textToSend && !imageFile) || sending) return;

        try {
            setSending(true);
            sendTypingStatus(false);
            if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

            setIsEmojiPickerOpen(false);
            setIsAttachMenuOpen(false);
            if (imageFile) {
                if (isAppPackageFile(imageFile)) {
                    setUploadProgress(5);
                    const uploaded = await api.uploadAttachment(imageFile, {
                        onProgress: (pct) => setUploadProgress(pct),
                    });
                    const encodedApp = encodeAppAttachmentContent({
                        url: uploaded.fileUrl,
                        fileName: uploaded.fileName || imageFile.name,
                        fileSize: uploaded.fileSize || imageFile.size,
                        ext: uploaded.extension || getFileExtension(imageFile.name),
                    });
                    await sendMessage(encodedApp, 'document', replyTo, imageFile.name);
                } else {
                    const attachmentData = await new Promise((resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = () => resolve(reader.result);
                        reader.onerror = () => reject(new Error('Could not read that file.'));
                        reader.readAsDataURL(imageFile);
                    });
                    const messageType = imageFile.type.startsWith('image/') ? 'image' : 'document';
                    await sendMessage(attachmentData, messageType, replyTo, imageFile.name);
                }
            }
            if (textToSend) await sendMessage(textToSend, 'text', imageFile ? null : replyTo);

            setContent('');
            setDraftOriginal('');
            setDraftTranslated('');
            setIsShowingOriginal(false);
            setCurrentDraftLang('');
            setImageFile(null);
            setImagePreview('');
            setUploadProgress(0);
            setShareStatusMsg('');
            setImageError('');
            onClearReply?.();
            if (textareaRef.current) textareaRef.current.style.height = 'auto';
        } catch (err) {
            console.error('Failed to submit message:', err);
            setUploadProgress(0);
            setImageError(err.message || 'Failed to send message.');
        } finally {
            setSending(false);
            textareaRef.current?.focus();
        }
    };

    // Modern Web Guidance: IME-safe Enter-to-Submit
    const handleKeyDown = (event) => {
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();

            // Block submission if composing natively with IME or keyCode is 229
            if (event.isComposing || event.keyCode === 229) {
                return;
            }

            if (formRef.current) {
                formRef.current.requestSubmit();
            } else {
                handleSubmit();
            }
        }
    };

    const handleAddEmoji = (emoji) => {
        setContent((prev) => prev + emoji);
        textareaRef.current?.focus();
    };

    const handleImageSelect = (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        setImageError('');
        setShareStatusMsg('');
        setUploadProgress(0);
        setIsAttachMenuOpen(false);
        if (!file) return;
        const isImage = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(file.type);
        const isApp = isAppPackageFile(file);
        if (!isImage && !isApp && !ALLOWED_DOCUMENT_TYPES.includes(file.type)) {
            setImageError('Choose an image, document, or App/APK (.apk, .xapk, .aab, .ipa, .exe, .dmg, .zip).');
            setImageFile(null);
            setImagePreview('');
            return;
        }
        const maxBytes = isApp ? MAX_APP_PACKAGE_BYTES : MAX_ATTACHMENT_SIZE;
        if (file.size > maxBytes) {
            setImageError(isApp ? 'App / APK files must be 100 MB or smaller.' : 'Files must be 8 MB or smaller.');
            setImageFile(null);
            setImagePreview('');
            return;
        }
        setImageFile(file);
        setImagePreview(isImage ? URL.createObjectURL(file) : '');
    };

    const handleSharePendingApp = async () => {
        if (!imageFile) return;
        const res = await shareAppAttachment({
            file: imageFile,
            fileName: imageFile.name,
            fileSize: imageFile.size,
        });
        if (res.shared) {
            setShareStatusMsg('Shared!');
            setTimeout(() => setShareStatusMsg(''), 2000);
        } else if (!res.cancelled) {
            setShareStatusMsg('Tap Send to share in chat');
            setTimeout(() => setShareStatusMsg(''), 2500);
        }
    };

    return (
        <div className="chat-composer-container">
            {isCameraOpen && typeof document !== 'undefined' && createPortal(
                <div
                    className="camera-capture-backdrop"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Capture a photo"
                    onClick={stopCamera}
                >
                    <div className="camera-capture-panel" onClick={(e) => e.stopPropagation()}>
                        <div className="camera-capture-header">
                            <h3><Camera size={18} /> Take a Photo</h3>
                            <button
                                type="button"
                                className="camera-close-btn"
                                onClick={stopCamera}
                                title="Close camera"
                                aria-label="Close camera"
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <div className="camera-video-wrapper">
                            <video
                                ref={cameraVideoRef}
                                autoPlay
                                muted
                                playsInline
                                aria-label="Camera preview"
                            />
                        </div>
                        <div className="camera-capture-actions">
                            <button
                                type="button"
                                className="camera-action-cancel"
                                onClick={stopCamera}
                                aria-label="Cancel"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="camera-capture-button"
                                onClick={capturePhoto}
                                title="Capture photo"
                                aria-label="Capture photo"
                            >
                                <Camera size={22} />
                            </button>
                            <button
                                type="button"
                                className="camera-action-ok"
                                onClick={capturePhoto}
                                title="Take photo"
                                aria-label="Take photo"
                            >
                                <Check size={16} />
                                <span>OK</span>
                            </button>
                        </div>
                    </div>
                </div>,
                document.body
            )}
            {(replyTo || imageFile || imageError) && (
                <div className="composer-context-bar">
                    {replyTo && (
                        <div className="composer-reply-context">
                            <span>Replying to {replyTo.senderId === user?._id ? 'your message' : 'their message'}</span>
                            <strong>{replyTo.messageType === 'image' ? 'Photo' : replyTo.messageType === 'document' ? 'Document' : replyTo.messageType === 'audio' ? 'Voice message' : replyTo.content}</strong>
                        </div>
                    )}
                    {imageFile && (
                        <div className={`composer-image-preview ${isAppPackageFile(imageFile) ? 'composer-app-preview' : ''}`}>
                            {imageFile.type.startsWith('image/') ? (
                                <img src={imagePreview} alt="Selected image preview" />
                            ) : isAppPackageFile(imageFile) ? (
                                <div className="composer-app-badge">
                                    <Package size={20} />
                                    <span>{(getFileExtension(imageFile.name) || 'APK').toUpperCase()}</span>
                                </div>
                            ) : (
                                <FileText size={24} />
                            )}
                            <div className="composer-file-meta">
                                <span className="composer-file-name">{imageFile.name}</span>
                                <span className="composer-file-size">
                                    {sending && uploadProgress > 0
                                        ? `Uploading… ${uploadProgress}%`
                                        : shareStatusMsg || formatFileSize(imageFile.size) || 'Ready to send'}
                                </span>
                                {sending && uploadProgress > 0 && (
                                    <div className="composer-upload-bar" aria-hidden="true">
                                        <div style={{ width: `${uploadProgress}%` }} />
                                    </div>
                                )}
                            </div>
                            {isAppPackageFile(imageFile) && (
                                <button
                                    type="button"
                                    className="composer-btn composer-share-app-btn"
                                    onClick={handleSharePendingApp}
                                    disabled={sending}
                                    title="Share APK / App"
                                    aria-label="Share APK or App"
                                >
                                    <Share2 size={15} />
                                </button>
                            )}
                            <button
                                type="button"
                                className="composer-btn"
                                onClick={() => { setImageFile(null); setImagePreview(''); setUploadProgress(0); setShareStatusMsg(''); }}
                                disabled={sending}
                                aria-label="Remove attachment"
                            >
                                <X size={16} />
                            </button>
                        </div>
                    )}
                    {imageError && <span className="composer-error" role="alert">{imageError}</span>}
                    {replyTo && (
                        <button type="button" className="composer-btn" onClick={onClearReply} aria-label="Cancel reply">
                            <X size={16} />
                        </button>
                    )}
                </div>
            )}

            {/* Emoji & Avatar Picker */}
            {isEmojiPickerOpen && (
                <div ref={emojiPickerRef} className="emoji-popup-bar" role="dialog" aria-label="Emoji & Avatar picker">
                    <div className="emoji-picker-header">
                        <div className="emoji-category-tabs">
                            {Object.entries(EMOJI_CATEGORIES).map(([catKey, cat]) => (
                                <button
                                    key={catKey}
                                    type="button"
                                    className={`emoji-cat-tab ${activeEmojiCat === catKey ? 'active' : ''}`}
                                    onClick={() => setActiveEmojiCat(catKey)}
                                    title={cat.label}
                                    aria-label={cat.label}
                                >
                                    <span>{cat.icon}</span>
                                </button>
                            ))}
                        </div>
                        <button
                            type="button"
                            className="emoji-picker-close"
                            onClick={() => setIsEmojiPickerOpen(false)}
                            title="Close emoji picker"
                            aria-label="Close emoji picker"
                        >
                            <X size={15} />
                        </button>
                    </div>
                    <div className="emoji-grid">
                        {EMOJI_CATEGORIES[activeEmojiCat]?.emojis.map((emoji, idx) => (
                            <button
                                key={idx}
                                type="button"
                                className="emoji-btn"
                                onClick={() => handleAddEmoji(emoji)}
                                title={emoji}
                            >
                                {emoji}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {draftOriginal && (
                <div className="composer-translate-bar" role="region" aria-label="Draft translation language">
                    <span className="composer-translate-label">
                        <Languages size={14} />
                        <span>Translate to:</span>
                    </span>
                    <div className="composer-translate-pills">
                        {COMPOSER_LANG_OPTIONS.map((opt) => (
                            <button
                                key={opt.value}
                                type="button"
                                className={`msg-lang-pill ${currentDraftLang === opt.value && !isShowingOriginal ? 'active' : ''}`}
                                onClick={() => handleTranslateDraft(opt.value)}
                                disabled={translatingDraft}
                            >
                                {opt.label}
                            </button>
                        ))}
                        <button
                            type="button"
                            className={`msg-lang-pill ${isShowingOriginal ? 'active' : ''}`}
                            onClick={handleToggleShowOriginal}
                            disabled={translatingDraft}
                        >
                            Original
                        </button>
                    </div>
                </div>
            )}

            <form ref={formRef} onSubmit={handleSubmit} className="chat-composer-form">
                <div className="composer-actions-left">
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/gif,image/webp,application/pdf,text/plain,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.apk,.xapk,.apks,.aab,.ipa,.exe,.msi,.dmg,.zip"
                        onChange={handleImageSelect}
                        hidden
                    />
                    <input
                        ref={appFileInputRef}
                        type="file"
                        accept=".apk,.xapk,.apks,.aab,.ipa,.exe,.msi,.dmg,.appimage,.deb,.rpm,.zip,application/vnd.android.package-archive,application/octet-stream"
                        onChange={handleImageSelect}
                        hidden
                    />
                    <div className="composer-attach-wrap" ref={attachMenuRef}>
                        <button
                            type="button"
                            className={`composer-btn ${isAttachMenuOpen ? 'active' : ''}`}
                            onClick={() => setIsAttachMenuOpen((open) => !open)}
                            title="Attach photo, document, or App / APK"
                            aria-label="Attach photo, document, or App / APK"
                            aria-expanded={isAttachMenuOpen}
                        >
                            <Paperclip size={20} />
                        </button>
                        {isAttachMenuOpen && (
                            <div className="composer-attach-menu" role="menu">
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                        setIsAttachMenuOpen(false);
                                        fileInputRef.current?.click();
                                    }}
                                >
                                    <ImageIcon size={16} />
                                    <span>Photo / Document</span>
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                        setIsAttachMenuOpen(false);
                                        appFileInputRef.current?.click();
                                    }}
                                >
                                    <Package size={16} />
                                    <span>App / APK (up to 100 MB)</span>
                                </button>
                            </div>
                        )}
                    </div>
                    <button type="button" className="composer-btn" onClick={openCamera} title="Capture photo with camera" aria-label="Capture photo with camera">
                        <Camera size={20} />
                    </button>
                    <button
                        type="button"
                        className={`composer-btn emoji-toggle-btn ${isEmojiPickerOpen ? 'active' : ''}`}
                        onClick={() => setIsEmojiPickerOpen((prev) => !prev)}
                        title="Emoji and avatar picker"
                        aria-label="Emoji and avatar picker"
                        aria-expanded={isEmojiPickerOpen}
                    >
                        <Smile size={20} />
                    </button>
                    <button
                        type="button"
                        className={`composer-btn ${translatingDraft ? 'spinning' : ''}`}
                        onClick={() => handleTranslateDraft()}
                        disabled={(!content.trim() && !draftOriginal) || translatingDraft}
                        title={translatingDraft ? 'Translating...' : currentDraftLang ? `Translate text (current: ${currentDraftLang} - click to cycle)` : 'Translate text'}
                        aria-label="Translate text"
                    >
                        <Languages size={20} />
                    </button>
                    {draftOriginal && (
                        <button
                            type="button"
                            className={`composer-btn ${isShowingOriginal ? 'active' : ''}`}
                            onClick={handleToggleShowOriginal}
                            title={isShowingOriginal ? 'Show translated text' : 'Show original text'}
                            aria-label="Show original"
                        >
                            <RotateCcw size={19} />
                        </button>
                    )}
                </div>

                <label htmlFor="chat-message-input" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
                    Type your message
                </label>
                <textarea
                    id="chat-message-input"
                    ref={textareaRef}
                    className="composer-textarea"
                    rows={1}
                    placeholder="Type a message... "
                    value={content}
                    onChange={handleInputChange}
                    onKeyDown={handleKeyDown}
                />

                {content.trim() || imageFile ? (
                    <button
                        type="submit"
                        className="send-msg-btn"
                        disabled={sending}
                        title="Send message (Enter)"
                        aria-label="Send message"
                    >
                        <Send size={18} />
                    </button>
                ) : (
                    <button
                        type="button"
                        className={`send-msg-btn voice-btn ${isRecording ? 'recording' : ''}`}
                        onClick={isRecording ? stopVoiceRecording : startVoiceRecording}
                        disabled={sending}
                        title={isRecording ? 'Stop and send voice message' : 'Record voice message'}
                        aria-label={isRecording ? 'Stop and send voice message' : 'Record voice message'}
                        aria-pressed={isRecording}
                    >
                        {isRecording ? <CircleStop size={19} /> : <Mic size={19} />}
                    </button>
                )}
            </form>
        </div>
    );
};
