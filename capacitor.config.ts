import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'de.fabia4.telematik',
  appName: 'Telematik',
  webDir: 'dist',
  backgroundColor: '#05080c',
  plugins: {
    SystemBars: {
      style: 'DARK',
      insetsHandling: 'native',
    },
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#05080c',
  },
};

export default config;
