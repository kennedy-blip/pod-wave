// POD-WAVE — Capacitor 6 package. appId com.podwave.app, version 1.0.0-build.57
/** @type {import('@capacitor/cli').CapacitorConfig} */
const config = {
  appId: 'com.podwave.app',
  appName: 'POD-WAVE',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  },
  plugins: {
    // Native plugins live in android/app/src/main/java/com/podwave/app/plugins/
    // PodMediaPlugin.kt — MediaStyle notification, audio focus, becoming-noisy pause
    // PodTimerPlugin.kt — exact-alarm sleep timer + fade scheduler
  }
};

export default config;
