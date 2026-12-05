// Expo's default Metro config (monorepo-aware), wrapped by Sentry so every bundle gets a debug id that
// ties production stack traces to the uploaded source maps.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
