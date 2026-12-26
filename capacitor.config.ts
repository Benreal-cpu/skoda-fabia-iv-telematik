import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'de.fabia4.telematik50l',
  appName: 'Fabia 50L',
  webDir: 'dist',
  backgroundColor: '#040608',
  android: {
    allowMixedContent: false,
  },
};

export default config;
