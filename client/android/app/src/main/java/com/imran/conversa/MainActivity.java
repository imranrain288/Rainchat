package com.imran.conversa;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {
    private static final int PERMISSION_REQUEST_CODE = 1001;
    private static final int NOTIFICATION_PERMISSION_CODE = 1002;
    private static final String CALL_CHANNEL_ID = "conversa_incoming_calls";
    private static final int INCOMING_CALL_NOTIFICATION_ID = 4201;

    private PermissionRequest pendingPermissionRequest;
    private Ringtone activeRingtone;
    private Vibrator activeVibrator;
    private volatile boolean isInForeground = true;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        createCallNotificationChannel();
        requestNotificationPermissionIfNeeded();

        Bridge bridge = getBridge();
        if (bridge != null) {
            WebView webView = bridge.getWebView();
            if (webView != null) {
                WebSettings settings = webView.getSettings();
                settings.setMediaPlaybackRequiresUserGesture(false);

                webView.addJavascriptInterface(new ConversaNativeBridge(), "ConversaNative");
                webView.setWebChromeClient(new CustomWebChromeClient(bridge));
            }
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                final WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null) {
                    String js = "(function() {" +
                                "  if (window.onAndroidBackButton && window.onAndroidBackButton()) {" +
                                "    return 'handled';" +
                                "  }" +
                                "  var evt = document.createEvent('Events');" +
                                "  evt.initEvent('backbutton', true, true);" +
                                "  if (!document.dispatchEvent(evt)) {" +
                                "    return 'handled';" +
                                "  }" +
                                "  return 'not_handled';" +
                                "})()";

                    webView.evaluateJavascript(js, value -> {
                        if ("\"handled\"".equals(value)) {
                            return;
                        }
                        if (webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            setEnabled(false);
                            getOnBackPressedDispatcher().onBackPressed();
                            setEnabled(true);
                        }
                    });
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        isInForeground = true;
    }

    @Override
    public void onPause() {
        isInForeground = false;
        super.onPause();
    }

    @Override
    public void onDestroy() {
        stopNativeCallAlert();
        super.onDestroy();
    }

    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(
                        this,
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        NOTIFICATION_PERMISSION_CODE
                );
            }
        }
    }

    private void createCallNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;

            NotificationChannel channel = new NotificationChannel(
                    CALL_CHANNEL_ID,
                    "Incoming Calls",
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Notifications and pop-ups for incoming audio and video calls");
            channel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
            channel.enableVibration(true);
            channel.setSound(null, null); // Ringtone is managed directly so it stops immediately on answer/decline
            manager.createNotificationChannel(channel);
        }
    }

    private void startNativeCallAlert(String callerName, String callType) {
        runOnUiThread(() -> {
            stopNativeCallAlert();

            // 1. Play device default ringtone
            try {
                Uri ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
                if (ringtoneUri == null) {
                    ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
                }
                if (ringtoneUri != null) {
                    activeRingtone = RingtoneManager.getRingtone(getApplicationContext(), ringtoneUri);
                    if (activeRingtone != null) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                            activeRingtone.setAudioAttributes(new AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                    .build());
                        }
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                            activeRingtone.setLooping(true);
                        }
                        activeRingtone.play();
                    }
                }
            } catch (Exception ignored) {
                // Ignore ringtone errors on emulators without audio output
            }

            // 2. Start repeating vibration
            try {
                activeVibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (activeVibrator != null && activeVibrator.hasVibrator()) {
                    long[] pattern = new long[]{0, 500, 300, 500, 1000};
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        activeVibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
                    } else {
                        activeVibrator.vibrate(pattern, 0);
                    }
                }
            } catch (Exception ignored) {
                // Ignore vibration errors
            }

            // 3. Pop up heads-up / full-screen incoming call notification and surface the app
            try {
                Intent openIntent = new Intent(this, MainActivity.class);
                openIntent.addFlags(
                        Intent.FLAG_ACTIVITY_NEW_TASK |
                        Intent.FLAG_ACTIVITY_SINGLE_TOP |
                        Intent.FLAG_ACTIVITY_CLEAR_TOP |
                        Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
                );
                int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
                }
                PendingIntent fullScreenPendingIntent = PendingIntent.getActivity(
                        this,
                        INCOMING_CALL_NOTIFICATION_ID,
                        openIntent,
                        pendingFlags
                );

                String title = "Incoming " + (callType != null && !callType.isEmpty() ? callType : "audio") + " call";
                String body = (callerName != null && !callerName.isEmpty() ? callerName : "Conversa user") + " is calling you";

                NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CALL_CHANNEL_ID)
                        .setSmallIcon(getApplicationInfo().icon)
                        .setContentTitle(title)
                        .setContentText(body)
                        .setCategory(NotificationCompat.CATEGORY_CALL)
                        .setPriority(NotificationCompat.PRIORITY_MAX)
                        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                        .setOngoing(true)
                        .setAutoCancel(true)
                        .setContentIntent(fullScreenPendingIntent)
                        .setFullScreenIntent(fullScreenPendingIntent, true);

                NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (manager != null) {
                    manager.notify(INCOMING_CALL_NOTIFICATION_ID, builder.build());
                }

                // Bring Conversa to foreground immediately if backgrounded while online
                if (!isInForeground) {
                    startActivity(openIntent);
                }
            } catch (Exception ignored) {
                // Ignore notification/foreground launch restrictions
            }
        });
    }

    private void stopNativeCallAlert() {
        runOnUiThread(() -> {
            if (activeRingtone != null) {
                try {
                    if (activeRingtone.isPlaying()) {
                        activeRingtone.stop();
                    }
                } catch (Exception ignored) {
                }
                activeRingtone = null;
            }
            if (activeVibrator != null) {
                try {
                    activeVibrator.cancel();
                } catch (Exception ignored) {
                }
                activeVibrator = null;
            }
            try {
                NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (manager != null) {
                    manager.cancel(INCOMING_CALL_NOTIFICATION_ID);
                }
            } catch (Exception ignored) {
            }
        });
    }

    private class ConversaNativeBridge {
        @JavascriptInterface
        public void openExternalUrl(String url) {
            if (url == null) return;
            String trimmed = url.trim();
            if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
                return;
            }
            runOnUiThread(() -> {
                try {
                    Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(trimmed));
                    browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(browserIntent);
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void notifyIncomingCall(String callerName, String callType) {
            startNativeCallAlert(callerName, callType);
        }

        @JavascriptInterface
        public void dismissIncomingCall() {
            stopNativeCallAlert();
        }
    }

    private class CustomWebChromeClient extends BridgeWebChromeClient {
        public CustomWebChromeClient(Bridge bridge) {
            super(bridge);
        }

        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            String[] resources = request.getResources();
            List<String> permissionsToRequest = new ArrayList<>();

            for (String resource : resources) {
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                    if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO)
                            != PackageManager.PERMISSION_GRANTED) {
                        permissionsToRequest.add(Manifest.permission.RECORD_AUDIO);
                    }
                } else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                    if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA)
                            != PackageManager.PERMISSION_GRANTED) {
                        permissionsToRequest.add(Manifest.permission.CAMERA);
                    }
                }
            }

            if (!permissionsToRequest.isEmpty()) {
                pendingPermissionRequest = request;
                ActivityCompat.requestPermissions(
                        MainActivity.this,
                        permissionsToRequest.toArray(new String[0]),
                        PERMISSION_REQUEST_CODE
                );
            } else {
                request.grant(resources);
            }
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == PERMISSION_REQUEST_CODE) {
            if (pendingPermissionRequest != null) {
                boolean hasAllPermissions = true;
                for (int result : grantResults) {
                    if (result != PackageManager.PERMISSION_GRANTED) {
                        hasAllPermissions = false;
                        break;
                    }
                }
                if (hasAllPermissions) {
                    pendingPermissionRequest.grant(pendingPermissionRequest.getResources());
                } else {
                    pendingPermissionRequest.deny();
                }
                pendingPermissionRequest = null;
            }
        }
    }
}
