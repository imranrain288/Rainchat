package com.imran.conversa;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.WindowManager;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;

/**
 * Foreground service (mediaProjection) that captures the Android device screen
 * using MediaProjection + VirtualDisplay + ImageReader and streams JPEG frames
 * to MainActivity's WebView canvas so WebRTC video/group calls can share the screen.
 */
public class ScreenCaptureService extends Service {
    public static final String ACTION_START = "com.imran.conversa.ACTION_START_SCREEN_CAPTURE";
    public static final String ACTION_STOP = "com.imran.conversa.ACTION_STOP_SCREEN_CAPTURE";
    public static final String EXTRA_RESULT_CODE = "extra_result_code";
    public static final String EXTRA_RESULT_DATA = "extra_result_data";

    private static final String CHANNEL_ID = "conversa_screen_share";
    private static final int NOTIFICATION_ID = 4202;
    private static final int MAX_CAPTURE_EDGE = 720;
    private static final long MIN_FRAME_INTERVAL_MS = 95L; // ~10.5 FPS

    public interface FrameListener {
        void onScreenCaptureStarted(int width, int height);
        void onScreenFrame(String base64Jpeg, int width, int height);
        void onScreenCaptureStopped();
        void onScreenCaptureError(String message);
    }

    private static volatile FrameListener frameListener;

    public static void setFrameListener(@Nullable FrameListener listener) {
        frameListener = listener;
    }

    private MediaProjection mediaProjection;
    private VirtualDisplay virtualDisplay;
    private ImageReader imageReader;
    private HandlerThread captureThread;
    private Handler captureHandler;
    private volatile long lastFrameSentMs = 0L;
    private volatile boolean isCapturing = false;
    private int captureWidth = 360;
    private int captureHeight = 640;

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_STOP;
        if (ACTION_STOP.equals(action)) {
            stopCapture(true);
            stopSelf();
            return START_NOT_STICKY;
        }

        if (intent == null) {
            stopSelf();
            return START_NOT_STICKY;
        }

        int resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED);
        Intent resultData;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            resultData = intent.getParcelableExtra(EXTRA_RESULT_DATA, Intent.class);
        } else {
            @SuppressWarnings("deprecation")
            Intent legacyData = intent.getParcelableExtra(EXTRA_RESULT_DATA);
            resultData = legacyData;
        }

        if (resultCode != Activity.RESULT_OK || resultData == null) {
            notifyError("Screen capture permission was not granted.");
            stopSelf();
            return START_NOT_STICKY;
        }

        startAsMediaProjectionForeground();
        startProjection(resultCode, resultData);
        return START_NOT_STICKY;
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        stopCapture(false);
        super.onDestroy();
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Screen Sharing",
                NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Shown while sharing your screen during a video call");
        channel.setSound(null, null);
        manager.createNotificationChannel(channel);
    }

    private void startAsMediaProjectionForeground() {
        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        }

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPending = PendingIntent.getActivity(this, NOTIFICATION_ID, openIntent, pendingFlags);

        Intent stopIntent = new Intent(this, ScreenCaptureService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPending = PendingIntent.getService(this, NOTIFICATION_ID + 1, stopIntent, pendingFlags);

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(getApplicationInfo().icon)
                .setContentTitle("Conversa — Sharing screen")
                .setContentText("Your screen is visible to participants in the video call")
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setOngoing(true)
                .setSilent(true)
                .setContentIntent(openPending)
                .addAction(0, "Stop sharing", stopPending)
                .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private void startProjection(int resultCode, Intent resultData) {
        stopCapture(false);

        try {
            MediaProjectionManager projectionManager =
                    (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            if (projectionManager == null) {
                notifyError("MediaProjection service is unavailable on this device.");
                stopSelf();
                return;
            }

            mediaProjection = projectionManager.getMediaProjection(resultCode, resultData);
            if (mediaProjection == null) {
                notifyError("Could not initialize screen capture.");
                stopSelf();
                return;
            }

            captureThread = new HandlerThread("ConversaScreenCapture");
            captureThread.start();
            captureHandler = new Handler(captureThread.getLooper());

            // Android 14+ (API 34+) requires registering a callback BEFORE createVirtualDisplay()
            mediaProjection.registerCallback(new MediaProjection.Callback() {
                @Override
                public void onStop() {
                    stopCapture(true);
                    stopSelf();
                }
            }, captureHandler);

            DisplayMetrics metrics = getResources().getDisplayMetrics();
            int screenW = metrics.widthPixels;
            int screenH = metrics.heightPixels;
            int densityDpi = metrics.densityDpi;

            try {
                WindowManager wm = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
                if (wm != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        android.graphics.Rect bounds = wm.getCurrentWindowMetrics().getBounds();
                        screenW = bounds.width();
                        screenH = bounds.height();
                    } else {
                        DisplayMetrics realMetrics = new DisplayMetrics();
                        @SuppressWarnings("deprecation")
                        android.view.Display defaultDisplay = wm.getDefaultDisplay();
                        if (defaultDisplay != null) {
                            defaultDisplay.getRealMetrics(realMetrics);
                            screenW = realMetrics.widthPixels;
                            screenH = realMetrics.heightPixels;
                            densityDpi = realMetrics.densityDpi;
                        }
                    }
                }
            } catch (Exception ignored) {
            }

            float scale = Math.min(1.0f, (float) MAX_CAPTURE_EDGE / Math.max(screenW, screenH));
            captureWidth = Math.max(240, ((int) (screenW * scale)) & ~1);
            captureHeight = Math.max(240, ((int) (screenH * scale)) & ~1);

            imageReader = ImageReader.newInstance(captureWidth, captureHeight, PixelFormat.RGBA_8888, 2);
            imageReader.setOnImageAvailableListener(this::handleAvailableImage, captureHandler);

            virtualDisplay = mediaProjection.createVirtualDisplay(
                    "ConversaScreenShare",
                    captureWidth,
                    captureHeight,
                    densityDpi,
                    DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                    imageReader.getSurface(),
                    null,
                    captureHandler
            );

            isCapturing = true;
            FrameListener listener = frameListener;
            if (listener != null) {
                listener.onScreenCaptureStarted(captureWidth, captureHeight);
            }
        } catch (Exception e) {
            notifyError("Could not start Android screen capture: " + e.getMessage());
            stopCapture(false);
            stopSelf();
        }
    }

    private void handleAvailableImage(ImageReader reader) {
        if (!isCapturing) return;
        Image image = null;
        try {
            image = reader.acquireLatestImage();
            if (image == null) return;

            long now = System.currentTimeMillis();
            if (now - lastFrameSentMs < MIN_FRAME_INTERVAL_MS) {
                return;
            }
            lastFrameSentMs = now;

            Image.Plane[] planes = image.getPlanes();
            if (planes == null || planes.length == 0) return;

            ByteBuffer buffer = planes[0].getBuffer();
            int pixelStride = planes[0].getPixelStride();
            int rowStride = planes[0].getRowStride();
            int rowPadding = rowStride - pixelStride * captureWidth;
            int paddedWidth = captureWidth + (pixelStride > 0 ? rowPadding / pixelStride : 0);

            Bitmap rawBitmap = Bitmap.createBitmap(paddedWidth, captureHeight, Bitmap.Config.ARGB_8888);
            rawBitmap.copyPixelsFromBuffer(buffer);

            Bitmap croppedBitmap = rawBitmap;
            if (paddedWidth != captureWidth) {
                croppedBitmap = Bitmap.createBitmap(rawBitmap, 0, 0, captureWidth, captureHeight);
                rawBitmap.recycle();
            }

            ByteArrayOutputStream baos = new ByteArrayOutputStream(32 * 1024);
            croppedBitmap.compress(Bitmap.CompressFormat.JPEG, 62, baos);
            croppedBitmap.recycle();

            String base64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
            FrameListener listener = frameListener;
            if (listener != null && isCapturing) {
                listener.onScreenFrame(base64, captureWidth, captureHeight);
            }
        } catch (Exception ignored) {
            // Skip dropped frame safely
        } finally {
            if (image != null) {
                try {
                    image.close();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private void stopCapture(boolean notifyStop) {
        boolean wasCapturing = isCapturing;
        isCapturing = false;

        if (virtualDisplay != null) {
            try {
                virtualDisplay.release();
            } catch (Exception ignored) {
            }
            virtualDisplay = null;
        }
        if (imageReader != null) {
            try {
                imageReader.setOnImageAvailableListener(null, null);
                imageReader.close();
            } catch (Exception ignored) {
            }
            imageReader = null;
        }
        if (mediaProjection != null) {
            MediaProjection mp = mediaProjection;
            mediaProjection = null;
            try {
                mp.stop();
            } catch (Exception ignored) {
            }
        }
        if (captureThread != null) {
            try {
                captureThread.quitSafely();
            } catch (Exception ignored) {
            }
            captureThread = null;
            captureHandler = null;
        }

        if (notifyStop && wasCapturing) {
            FrameListener listener = frameListener;
            if (listener != null) {
                listener.onScreenCaptureStopped();
            }
        }
    }

    private void notifyError(String message) {
        FrameListener listener = frameListener;
        if (listener != null) {
            listener.onScreenCaptureError(message);
        }
    }
}
