import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.blocktobrick.app',
  appName: 'Block to Brick',
  webDir: 'dist',
  backgroundColor: '#0a0a0c',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#0a0a0c',
    allowMixedContent: false,
  },
};

export default config;
