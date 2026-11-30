// metro.config.js
// Required for Firebase JS SDK compatibility with Expo SDK 53 Metro bundler (.cjs & package exports).
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.sourceExts.push('cjs');
config.resolver.unstable_enablePackageExports = false;

module.exports = config;
