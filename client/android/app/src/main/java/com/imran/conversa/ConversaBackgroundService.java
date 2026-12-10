package com.imran.conversa;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.os.VibrationEffect;
import android.os.Vibrator;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/**
 * Keeps the signed-in user marked Online whenever Wi-Fi or Mobile Data is available
 * (even when the app is closed) and wakes the device with a full-screen incoming call
 * notification when someone calls.
 */
public class ConversaBackgroundService extends Service {
    public static final String PREFS_NAME = "conversa_background_presence";
    public static final String KEY_API_ORIGIN = "api_origin";
    public static final String KEY_USER_ID = "user_id";
    public static final String KEY_TOKEN = "token";
    public static final String KEY_LAST_APP_VERSION = "last_app_version";

    public static final String ACTION_START = "com.imran.conversa.ACTION_START_PRESENCE";
    public static final String ACTION_STOP = "com.imran.conversa.ACTION_STOP_PRESENCE";
    public static final String ACTION_DECLINE_CALL = "com.imran.conversa.ACTION_DECLINE_CALL";
    public static final String ACTION_DISMISS_CALL = "com.imran.conversa.ACTION_DISMISS_CALL";
    public static final String EXTRA_CALL_ID = "extra_call_id";
    public static final String EXTRA_AUTO_ANSWER_CALL_ID = "extra_auto_answer_call_id";

    private static final String PRESENCE_CHANNEL_ID = "conversa_background_presence";
    private static final String CALL_CHANNEL_ID = "conversa_incoming_calls";
    private static final String MESSAGE_CHANNEL_ID = "conversa_messages";
    private static final int FOREGROUND_NOTIFICATION_ID = 4200;
    private static final int INCOMING_CALL_NOTIFICATION_ID = 4201;
    private static final int APP_UPDATE_NOTIFICATION_ID = 4205;
    private static final int MESSAGE_NOTIFICATION_BASE_ID = 4300;

    private volatile boolean isRunning = false;
    private volatile boolean isNetworkAvailable = false;
    private volatile HttpURLConnection activeStreamConnection;
    private Thread streamThread;
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;

    private Ringtone bgRingtone;
    private Vibrator bgVibrator;

    public static void saveCredentials(Context context, String apiOrigin, String userId, String token) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
                .putString(KEY_API_ORIGIN, apiOrigin)
                .putString(KEY_USER_ID, userId)
                .putString(KEY_TOKEN, token)
                .apply();
    }

    public static void clearCredentials(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().clear().apply();
    }

    public static boolean hasCredentials(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String origin = prefs.getString(KEY_API_ORIGIN, "");
        String token = prefs.getString(KEY_TOKEN, "");
        return origin != null && !origin.isEmpty() && token != null && !token.isEmpty();
    }

    public static void startServiceCompat(Context context) {
        if (!hasCredentials(context)) return;
        Intent intent = new Intent(context, ConversaBackgroundService.class);
        intent.setAction(ACTION_START);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
        } catch (Exception ignored) {
            // Android 12+ background start restrictions if called outside allowed context
        }
    }

    public static void stopServiceCompat(Context context) {
        clearCredentials(context);
        Intent intent = new Intent(context, ConversaBackgroundService.class);
        intent.setAction(ACTION_STOP);
        try {
            context.stopService(intent);
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannels();
        registerNetworkMonitor();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;

        if (ACTION_STOP.equals(action)) {
            stopBackgroundCallAlert();
            stopSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_DISMISS_CALL.equals(action)) {
            stopBackgroundCallAlert();
            return hasCredentials(this) ? START_STICKY : START_NOT_STICKY;
        }

        if (ACTION_DECLINE_CALL.equals(action)) {
            String callId = intent != null ? intent.getStringExtra(EXTRA_CALL_ID) : null;
            stopBackgroundCallAlert();
            declineCallRemotely(callId);
            return hasCredentials(this) ? START_STICKY : START_NOT_STICKY;
        }

        if (!hasCredentials(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }

        startAsForeground();
        ensureStreamLoopRunning();
        return START_STICKY;
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        isRunning = false;
        closeActiveStream();
        stopBackgroundCallAlert();
        unregisterNetworkMonitor();
        super.onDestroy();
    }

    private void startAsForeground() {
        Notification notification = buildPresenceNotification();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                        FOREGROUND_NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                );
            } else {
                startForeground(FOREGROUND_NOTIFICATION_ID, notification);
            }
        } catch (Exception ignored) {
            // Fallback to basic foreground call if needed
            try {
                startForeground(FOREGROUND_NOTIFICATION_ID, notification);
            } catch (Exception ignoredInner) {
            }
        }
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        NotificationChannel presenceChannel = new NotificationChannel(
                PRESENCE_CHANNEL_ID,
                "Background Connection",
                NotificationManager.IMPORTANCE_MIN
        );
        presenceChannel.setDescription("Keeps Conversa reachable for incoming calls when connected to Wi-Fi or mobile data");
        presenceChannel.setShowBadge(false);
        presenceChannel.setSound(null, null);
        manager.createNotificationChannel(presenceChannel);

        NotificationChannel callChannel = new NotificationChannel(
                CALL_CHANNEL_ID,
                "Incoming Calls",
                NotificationManager.IMPORTANCE_HIGH
        );
        callChannel.setDescription("Notifications and pop-ups for incoming audio and video calls");
        callChannel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        callChannel.enableVibration(true);
        callChannel.setSound(null, null);
        manager.createNotificationChannel(callChannel);

        NotificationChannel messageChannel = new NotificationChannel(
                MESSAGE_CHANNEL_ID,
                "Messages",
                NotificationManager.IMPORTANCE_HIGH
        );
        messageChannel.setDescription("Notifications for messages received while Conversa is closed or offline");
        messageChannel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        messageChannel.enableVibration(true);
        manager.createNotificationChannel(messageChannel);
    }

    private Notification buildPresenceNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent openPending = PendingIntent.getActivity(this, 4200, openIntent, flags);

        return new NotificationCompat.Builder(this, PRESENCE_CHANNEL_ID)
                .setSmallIcon(getApplicationInfo().icon)
                .setContentTitle("Conversa")
                .setContentText("Ready for incoming calls and messages")
                .setPriority(NotificationCompat.PRIORITY_MIN)
                .setSilent(true)
                .setOngoing(true)
                .setContentIntent(openPending)
                .build();
    }

    private void registerNetworkMonitor() {
        connectivityManager = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        isNetworkAvailable = checkCurrentNetworkConnected();
        if (connectivityManager == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return;

        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(@NonNull Network network) {
                isNetworkAvailable = true;
                if (isRunning && hasCredentials(ConversaBackgroundService.this)) {
                    ensureStreamLoopRunning();
                }
            }

            @Override
            public void onLost(@NonNull Network network) {
                isNetworkAvailable = checkCurrentNetworkConnected();
                if (!isNetworkAvailable) {
                    closeActiveStream();
                }
            }
        };
        try {
            connectivityManager.registerDefaultNetworkCallback(networkCallback);
        } catch (Exception ignored) {
        }
    }

    private void unregisterNetworkMonitor() {
        if (connectivityManager != null && networkCallback != null) {
            try {
                connectivityManager.unregisterNetworkCallback(networkCallback);
            } catch (Exception ignored) {
            }
        }
        networkCallback = null;
    }

    private boolean checkCurrentNetworkConnected() {
        if (connectivityManager == null) return false;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Network active = connectivityManager.getActiveNetwork();
                if (active == null) return false;
                NetworkCapabilities caps = connectivityManager.getNetworkCapabilities(active);
                if (caps == null) return false;
                return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                        && (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                        || caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                        || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET));
            }
        } catch (Exception ignored) {
        }
        return true;
    }

    private synchronized void ensureStreamLoopRunning() {
        if (isRunning && streamThread != null && streamThread.isAlive()) {
            return;
        }
        isRunning = true;
        streamThread = new Thread(this::runPresenceStreamLoop, "ConversaPresenceSSE");
        streamThread.start();
    }

    private void closeActiveStream() {
        HttpURLConnection conn = activeStreamConnection;
        activeStreamConnection = null;
        if (conn != null) {
            try {
                conn.disconnect();
            } catch (Exception ignored) {
            }
        }
    }

    private void runPresenceStreamLoop() {
        long retryDelayMs = 2000;
        while (isRunning && hasCredentials(this)) {
            if (!checkCurrentNetworkConnected()) {
                try {
                    Thread.sleep(3000);
                } catch (InterruptedException ignored) {
                    break;
                }
                continue;
            }

            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String apiOrigin = prefs.getString(KEY_API_ORIGIN, "");
            String token = prefs.getString(KEY_TOKEN, "");
            if (apiOrigin == null || apiOrigin.isEmpty() || token == null || token.isEmpty()) {
                break;
            }

            HttpURLConnection conn = null;
            try {
                String endpoint = apiOrigin.replaceAll("/+$", "") + "/api/users/presence/stream";
                URL url = new URL(endpoint);
                conn = (HttpURLConnection) url.openConnection();
                activeStreamConnection = conn;
                conn.setRequestMethod("GET");
                conn.setRequestProperty("Authorization", "Bearer " + token);
                conn.setRequestProperty("Accept", "text/event-stream");
                conn.setRequestProperty("Cache-Control", "no-cache");
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(65000); // server sends : ping every 20s

                int status = conn.getResponseCode();
                if (status == 401 || status == 403) {
                    // Token expired; stop retrying until user logs in again
                    clearCredentials(this);
                    break;
                }

                if (status == 200) {
                    retryDelayMs = 2000;
                    try (BufferedReader reader = new BufferedReader(
                            new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                        String line;
                        String currentEvent = "message";
                        StringBuilder dataBuf = new StringBuilder();

                        while (isRunning && (line = reader.readLine()) != null) {
                            if (line.startsWith(":")) {
                                continue; // heartbeat comment
                            }
                            if (line.isEmpty()) {
                                if (dataBuf.length() > 0) {
                                    handleSseEvent(currentEvent, dataBuf.toString());
                                    dataBuf.setLength(0);
                                }
                                currentEvent = "message";
                            } else if (line.startsWith("event:")) {
                                currentEvent = line.substring(6).trim();
                            } else if (line.startsWith("data:")) {
                                if (dataBuf.length() > 0) dataBuf.append('\n');
                                dataBuf.append(line.substring(5).trim());
                            }
                        }
                    }
                }
            } catch (Exception ignored) {
                // Transient drop / mobile data switch — will reconnect cleanly
            } finally {
                if (conn != null) {
                    try {
                        conn.disconnect();
                    } catch (Exception ignored) {
                    }
                }
                if (activeStreamConnection == conn) {
                    activeStreamConnection = null;
                }
            }

            if (!isRunning) break;
            try {
                Thread.sleep(retryDelayMs);
                retryDelayMs = Math.min(retryDelayMs * 2, 15000);
            } catch (InterruptedException ignored) {
                break;
            }
        }
    }

    private void handleSseEvent(String eventName, String jsonData) {
        try {
            JSONObject obj = new JSONObject(jsonData);
            if ("incoming_call".equals(eventName)) {
                String callId = obj.optString("callId", "");
                String callerName = obj.optString("callerName", "Conversa user");
                String callType = obj.optString("callType", "audio");
                boolean isGroup = obj.optBoolean("isGroup", false);
                showBackgroundIncomingCall(callId, callerName, callType, isGroup);
            } else if ("call_ended".equals(eventName)) {
                stopBackgroundCallAlert();
            } else if ("new_message".equals(eventName)) {
                String senderName = obj.optString("senderName", "Conversa");
                String preview = obj.optString("preview", "You received a new message");
                String senderId = obj.optString("senderId", "default");
                showBackgroundMessageNotification(senderName, preview, senderId);
            } else if ("app_update".equals(eventName)) {
                String version = obj.optString("version", "");
                String message = obj.optString("message", "Conversa has been updated with new features!");
                handleRemoteAppVersion(version, message, true);
            } else if ("connected".equals(eventName)) {
                String version = obj.optString("appVersion", "");
                String message = obj.optString("updateMessage", "Conversa has been updated with new features!");
                handleRemoteAppVersion(version, message, false);
            }
        } catch (Exception ignored) {
        }
    }

    private void handleRemoteAppVersion(String version, String message, boolean forceNotify) {
        if (version == null || version.isEmpty()) return;
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String previousVersion = prefs.getString(KEY_LAST_APP_VERSION, "");
        if (previousVersion == null || previousVersion.isEmpty()) {
            prefs.edit().putString(KEY_LAST_APP_VERSION, version).apply();
            if (!forceNotify) return;
        }
        if (!forceNotify && version.equals(previousVersion)) return;
        prefs.edit().putString(KEY_LAST_APP_VERSION, version).apply();
        showAppUpdateNotification(version, message);
    }

    private void showAppUpdateNotification(String version, String message) {
        try {
            int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
            }
            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK |
                    Intent.FLAG_ACTIVITY_SINGLE_TOP |
                    Intent.FLAG_ACTIVITY_CLEAR_TOP
            );
            PendingIntent openPending = PendingIntent.getActivity(this, APP_UPDATE_NOTIFICATION_ID, openIntent, pendingFlags);

            String title = "Conversa Updated";
            String body = (message != null && !message.isEmpty())
                    ? message
                    : "A new version of Conversa is available. Tap to open.";

            NotificationCompat.Builder builder = new NotificationCompat.Builder(this, MESSAGE_CHANNEL_ID)
                    .setSmallIcon(getApplicationInfo().icon)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                    .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setDefaults(NotificationCompat.DEFAULT_ALL)
                    .setAutoCancel(true)
                    .setContentIntent(openPending);

            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.notify(APP_UPDATE_NOTIFICATION_ID, builder.build());
            }
        } catch (Exception ignored) {
        }
    }

    private void showBackgroundMessageNotification(String senderName, String preview, String senderId) {
        try {
            int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
            }
            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK |
                    Intent.FLAG_ACTIVITY_SINGLE_TOP |
                    Intent.FLAG_ACTIVITY_CLEAR_TOP
            );
            int notifId = MESSAGE_NOTIFICATION_BASE_ID + Math.abs((senderId != null ? senderId : "msg").hashCode() % 500);
            PendingIntent openPending = PendingIntent.getActivity(this, notifId, openIntent, pendingFlags);

            NotificationCompat.Builder builder = new NotificationCompat.Builder(this, MESSAGE_CHANNEL_ID)
                    .setSmallIcon(getApplicationInfo().icon)
                    .setContentTitle(senderName != null && !senderName.isEmpty() ? senderName : "Conversa")
                    .setContentText(preview != null && !preview.isEmpty() ? preview : "You received a new message")
                    .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setDefaults(NotificationCompat.DEFAULT_ALL)
                    .setAutoCancel(true)
                    .setContentIntent(openPending);

            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.notify(notifId, builder.build());
            }
        } catch (Exception ignored) {
        }
    }

    private void showBackgroundIncomingCall(String callId, String callerName, String callType, boolean isGroup) {
        stopBackgroundCallAlert();

        // 1. Start device ringtone
        try {
            Uri ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            if (ringtoneUri == null) {
                ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            }
            if (ringtoneUri != null) {
                bgRingtone = RingtoneManager.getRingtone(getApplicationContext(), ringtoneUri);
                if (bgRingtone != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        bgRingtone.setAudioAttributes(new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                .build());
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        bgRingtone.setLooping(true);
                    }
                    bgRingtone.play();
                }
            }
        } catch (Exception ignored) {
        }

        // 2. Start repeating vibration
        try {
            bgVibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (bgVibrator != null && bgVibrator.hasVibrator()) {
                long[] pattern = new long[]{0, 500, 300, 500, 1000};
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    bgVibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
                } else {
                    bgVibrator.vibrate(pattern, 0);
                }
            }
        } catch (Exception ignored) {
        }

        // 3. Post high-priority full-screen incoming call notification with Answer & Decline buttons
        try {
            int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
            }

            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK |
                    Intent.FLAG_ACTIVITY_SINGLE_TOP |
                    Intent.FLAG_ACTIVITY_CLEAR_TOP |
                    Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
            );
            PendingIntent fullScreenPending = PendingIntent.getActivity(
                    this, INCOMING_CALL_NOTIFICATION_ID, openIntent, pendingFlags
            );

            Intent answerIntent = new Intent(this, MainActivity.class);
            answerIntent.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK |
                    Intent.FLAG_ACTIVITY_SINGLE_TOP |
                    Intent.FLAG_ACTIVITY_CLEAR_TOP |
                    Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
            );
            answerIntent.putExtra(EXTRA_AUTO_ANSWER_CALL_ID, callId);
            PendingIntent answerPending = PendingIntent.getActivity(
                    this, INCOMING_CALL_NOTIFICATION_ID + 1, answerIntent, pendingFlags
            );

            Intent declineIntent = new Intent(this, ConversaBackgroundService.class);
            declineIntent.setAction(ACTION_DECLINE_CALL);
            declineIntent.putExtra(EXTRA_CALL_ID, callId);
            PendingIntent declinePending = PendingIntent.getService(
                    this, INCOMING_CALL_NOTIFICATION_ID + 2, declineIntent, pendingFlags
            );

            String title = "Incoming " + (isGroup ? "group " : "")
                    + (callType != null && !callType.isEmpty() ? callType : "audio") + " call";
            String body = (callerName != null && !callerName.isEmpty() ? callerName : "Conversa user")
                    + " is calling you";

            NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CALL_CHANNEL_ID)
                    .setSmallIcon(getApplicationInfo().icon)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setCategory(NotificationCompat.CATEGORY_CALL)
                    .setPriority(NotificationCompat.PRIORITY_MAX)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setOngoing(true)
                    .setAutoCancel(true)
                    .setContentIntent(fullScreenPending)
                    .setFullScreenIntent(fullScreenPending, true)
                    .addAction(0, "Decline", declinePending)
                    .addAction(0, "Answer", answerPending);

            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.notify(INCOMING_CALL_NOTIFICATION_ID, builder.build());
            }
        } catch (Exception ignored) {
        }
    }

    private void stopBackgroundCallAlert() {
        if (bgRingtone != null) {
            try {
                if (bgRingtone.isPlaying()) bgRingtone.stop();
            } catch (Exception ignored) {
            }
            bgRingtone = null;
        }
        if (bgVibrator != null) {
            try {
                bgVibrator.cancel();
            } catch (Exception ignored) {
            }
            bgVibrator = null;
        }
        try {
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.cancel(INCOMING_CALL_NOTIFICATION_ID);
            }
        } catch (Exception ignored) {
        }
    }

    private void declineCallRemotely(String callId) {
        new Thread(() -> {
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String apiOrigin = prefs.getString(KEY_API_ORIGIN, "");
            String token = prefs.getString(KEY_TOKEN, "");
            if (apiOrigin == null || apiOrigin.isEmpty() || token == null || token.isEmpty()) return;

            HttpURLConnection conn = null;
            try {
                String endpoint = apiOrigin.replaceAll("/+$", "") + "/api/users/presence/decline-call";
                conn = (HttpURLConnection) new URL(endpoint).openConnection();
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Authorization", "Bearer " + token);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setDoOutput(true);
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(10000);
                JSONObject body = new JSONObject();
                if (callId != null) body.put("callId", callId);
                byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(bytes);
                }
                conn.getResponseCode();
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        }, "ConversaDeclineCall").start();
    }
}
