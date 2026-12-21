package io.github.maxlzyver.codexmobile;

import android.app.Activity;
import android.app.Dialog;
import android.hardware.Camera;
import android.view.Gravity;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.view.Surface;
import android.view.OrientationEventListener;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.PlanarYUVLuminanceSource;
import com.google.zxing.ReaderException;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;

import java.util.Collections;
import java.util.EnumMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

@SuppressWarnings("deprecation")
final class QrScanner implements SurfaceHolder.Callback {
    private final Activity activity;
    private final Consumer<String> onRead;
    private final Dialog dialog;
    private final ExecutorService decoder = Executors.newSingleThreadExecutor();
    private final AtomicBoolean decoding = new AtomicBoolean();
    private volatile boolean closed;
    private Camera camera;
    private final FrameLayout stage;
    private final SurfaceView preview;
    private final Camera.CameraInfo info = new Camera.CameraInfo();
    private final OrientationEventListener rotationListener;
    private int sensorWidth, sensorHeight, rotation = -1;

    QrScanner(Activity activity, Consumer<String> onRead) {
        this.activity = activity;
        this.onRead = onRead;
        dialog = new Dialog(activity, android.R.style.Theme_Material_NoActionBar_Fullscreen);
        LinearLayout column = new LinearLayout(activity);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setBackgroundColor(0xff101820);
        column.setFitsSystemWindows(true);
        TextView hint = new TextView(activity);
        hint.setText("将电脑上的连接二维码放入取景框");
        hint.setTextColor(0xfff7fbff);
        hint.setGravity(Gravity.CENTER);
        column.addView(hint, new LinearLayout.LayoutParams(-1, dp(52)));
        stage = new FrameLayout(activity);
        column.addView(stage, new LinearLayout.LayoutParams(-1, 0, 1));
        preview = new SurfaceView(activity);
        preview.setContentDescription("二维码取景画面");
        stage.addView(preview, new FrameLayout.LayoutParams(-1, -1, Gravity.CENTER));
        stage.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob) -> fitPreview());
        rotationListener = new OrientationEventListener(activity) {
            @Override public void onOrientationChanged(int angle) {
                if (camera != null && displayRotation() != rotation) fitPreview();
            }
        };
        preview.setOnClickListener(v -> focus());

        preview.getHolder().addCallback(this);
        Button cancel = new Button(activity);
        cancel.setText("取消");
        cancel.setTextColor(0xfff7fbff);
        cancel.setBackgroundColor(0xff243648);
        cancel.setMinHeight(dp(48));
        cancel.setOnClickListener(view -> dialog.dismiss());
        column.addView(cancel);
        dialog.setContentView(column);
        dialog.setOnDismissListener(value -> {
            closed = true;
            rotationListener.disable();
            releaseCamera();
            decoder.shutdownNow();
        });
        dialog.show();
        if (dialog.getWindow() != null) dialog.getWindow().setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    }

    private int dp(float value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }

    boolean isShowing() { return dialog.isShowing(); }
    void close() { dialog.dismiss(); }

    private int displayRotation() {
        int display = activity.getWindowManager().getDefaultDisplay().getRotation();
        int degrees = display == Surface.ROTATION_90 ? 90 : display == Surface.ROTATION_180 ? 180 : display == Surface.ROTATION_270 ? 270 : 0;
        return PreviewGeometry.rotation(info.orientation, degrees, info.facing == Camera.CameraInfo.CAMERA_FACING_FRONT);
    }
    private void fitPreview() {
        if (closed || camera == null || sensorWidth <= 0 || stage.getWidth() == 0 || stage.getHeight() == 0) return;
        int angle = displayRotation();
        if (angle != rotation) {
            try { camera.setDisplayOrientation(angle); rotation = angle; }
            catch (RuntimeException e) { close(); return; }
        }
        int[] size = PreviewGeometry.fit(stage.getWidth(), stage.getHeight(), sensorWidth, sensorHeight, angle);
        preview.setLayoutParams(new FrameLayout.LayoutParams(size[0], size[1], Gravity.CENTER));
    }
    private void focus() {
        if (closed || camera == null) return;
        try {
            if (Camera.Parameters.FOCUS_MODE_AUTO.equals(camera.getParameters().getFocusMode())) camera.autoFocus(null);
        } catch (RuntimeException ignored) {}
    }

    @Override public void surfaceCreated(SurfaceHolder holder) {
        try {
            int id = 0;
            for (int index = 0; index < Camera.getNumberOfCameras(); index++) {
                Camera.getCameraInfo(index, info);
                if (info.facing == Camera.CameraInfo.CAMERA_FACING_BACK) { id = index; break; }
            }
            Camera.getCameraInfo(id, info);
            camera = Camera.open(id);
            Camera.Parameters settings = camera.getParameters();
            java.util.List<String> focusModes = settings.getSupportedFocusModes();
            if (focusModes != null && focusModes.contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE))
                settings.setFocusMode(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE);
            else if (focusModes != null && focusModes.contains(Camera.Parameters.FOCUS_MODE_AUTO))
                settings.setFocusMode(Camera.Parameters.FOCUS_MODE_AUTO);
            if (settings.isZoomSupported()) settings.setZoom(0);
            Camera.Size best = settings.getPreviewSize();
            double bestScore = Double.MAX_VALUE;
            if (settings.getSupportedPreviewSizes() != null) for (Camera.Size size : settings.getSupportedPreviewSizes()) {
                // Prefer a 4:3, roughly one-megapixel full sensor frame over a narrow video crop.
                double score = Math.abs(size.width / (double)size.height - 4.0/3) * 900 + Math.abs(size.width - 1280);
                if (score < bestScore) { best = size; bestScore = score; }
            }
            settings.setPreviewSize(best.width, best.height);
            camera.setParameters(settings);
            Camera.Size actual = camera.getParameters().getPreviewSize();
            int width = sensorWidth = actual.width, height = sensorHeight = actual.height;
            rotation = -1;
            fitPreview();
            if (camera == null) return;
            rotationListener.enable();
            camera.setPreviewDisplay(holder);
            camera.setPreviewCallback((bytes, ignored) -> {
                if (!closed && decoding.compareAndSet(false, true)) decoder.execute(() -> decode(bytes, width, height));
            });
            camera.startPreview();
            focus();
        } catch (Exception error) {
            Toast.makeText(activity, "无法打开相机，可粘贴电脑上的配对链接。", Toast.LENGTH_LONG).show();
            dialog.dismiss();
        }
    }

    private void decode(byte[] bytes, int width, int height) {
        try {
            if (bytes == null || bytes.length < (long) width * height) return;
            PlanarYUVLuminanceSource source = new PlanarYUVLuminanceSource(bytes, width, height, 0, 0, width, height, false);
            EnumMap<DecodeHintType, Object> hints = new EnumMap<>(DecodeHintType.class);
            hints.put(DecodeHintType.POSSIBLE_FORMATS, Collections.singletonList(BarcodeFormat.QR_CODE));
            hints.put(DecodeHintType.TRY_HARDER, Boolean.TRUE);
            String text = new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(source)), hints).getText();
            activity.runOnUiThread(() -> {
                if (closed) return;
                dialog.dismiss();
                onRead.accept(text);
            });
        } catch (ReaderException ignored) {
            // Continue scanning the next frame.
        } finally {
            decoding.set(false);
        }
    }

    private void releaseCamera() {
        if (camera == null) return;
        try { camera.setPreviewCallback(null); } catch (RuntimeException ignored) {}
        try { camera.stopPreview(); } catch (RuntimeException ignored) {}
        camera.release();
        camera = null;
    }

    @Override public void surfaceChanged(SurfaceHolder holder, int format, int width, int height) {}
    @Override public void surfaceDestroyed(SurfaceHolder holder) { releaseCamera(); }
}
