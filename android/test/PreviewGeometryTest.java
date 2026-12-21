package io.github.maxlzyver.codexmobile;

public final class PreviewGeometryTest {
    public static void main(String[] args) {
        check(320, 456, 1280, 720, 90, 257, 456);
        check(800, 340, 1280, 720, 0, 604, 340);
        check(1200, 1650, 1280, 960, 270, 1200, 1600);
        check(600, 600, 1280, 960, 180, 600, 450);
        check(300, 100, 640, 480, 0, 133, 100);
        for (int display = 0; display < 360; display += 90) {
            if (PreviewGeometry.rotation(90, display, false) != (450 - display) % 360) throw new AssertionError();
            if (PreviewGeometry.rotation(270, display, true) != (450 - display) % 360) throw new AssertionError();
        }
        System.out.println("Portrait, landscape, split-screen, tablet and front/back orientation passed");
    }
    static void check(int w, int h, int sensorW, int sensorH, int rotation, int expectedW, int expectedH) {
        int[] size = PreviewGeometry.fit(w,h,sensorW,sensorH,rotation);
        if (size[0] != expectedW || size[1] != expectedH) throw new AssertionError(java.util.Arrays.toString(size));
    }
}
