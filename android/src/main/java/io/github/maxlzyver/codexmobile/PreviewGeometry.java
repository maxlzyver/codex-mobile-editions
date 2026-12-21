package io.github.maxlzyver.codexmobile;

/** SurfaceView must show exactly the entire buffer that the QR decoder receives. */
final class PreviewGeometry {
    static int rotation(int sensor, int display, boolean front) {
        return (360 + (front ? -sensor : sensor) - display + 360) % 360;
    }
    static int[] fit(int width, int height, int bufferW, int bufferH, int rotation) {
        boolean swap = rotation % 180 != 0;
        int w = swap ? bufferH : bufferW, h = swap ? bufferW : bufferH;
        double scale = Math.min((double) width / w, (double) height / h);
        return new int[]{Math.max(1, (int) Math.round(w * scale)), Math.max(1, (int) Math.round(h * scale))};
    }
}
