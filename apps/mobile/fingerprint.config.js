// Read by @expo/fingerprint, which works out the app's runtime version (runtimeVersion.policy "fingerprint").
// EAS computes it on the PC that runs `eas build` and again on the builder, and the build fails with
// "Runtime version mismatch" if the two differ. Sentry's `disableAutoUpload` depends on SENTRY_AUTH_TOKEN
// (app.config.ts), which only the builder has, and it only decides whether source maps are uploaded, so it is
// left out of the hash.
const SENTRY_PLUGIN = '@sentry/react-native/expo';

/** @type {import('@expo/fingerprint').Config} */
module.exports = {
  fileHookTransform(source, chunk) {
    if (source.type !== 'contents' || source.id !== 'expoConfig' || typeof chunk !== 'string') return chunk;
    const config = JSON.parse(chunk);
    for (const plugin of config.plugins ?? []) {
      if (Array.isArray(plugin) && plugin[0] === SENTRY_PLUGIN && plugin[1]) delete plugin[1].disableAutoUpload;
    }
    return JSON.stringify(config);
  },
};
