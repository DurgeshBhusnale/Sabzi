// The runtime version is a fingerprint of the app config. EAS computes it on the owner's PC and again on the
// builder, and fails with "Runtime version mismatch" when they differ. Sentry's disableAutoUpload depends on
// SENTRY_AUTH_TOKEN, which only the builder has, so the fingerprint must ignore it.
import { sentryPlugin } from '../app.config';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { fileHookTransform } = require('../fingerprint.config.js') as {
  fileHookTransform: (source: { type: string; id?: string; filePath?: string }, chunk: string | null, end: boolean, enc: string) => string | null;
};

const configJson = (token?: string) =>
  JSON.stringify({ name: 'Pheri', plugins: ['expo-router', sentryPlugin(token ? { SENTRY_AUTH_TOKEN: token } : {})] });
const hashed = (json: string) => fileHookTransform({ type: 'contents', id: 'expoConfig' }, json, true, 'utf8');

describe('fingerprint config', () => {
  it('gives the same app config hash input with and without a Sentry auth token', () => {
    expect(configJson()).not.toEqual(configJson('t'));
    expect(hashed(configJson())).toEqual(hashed(configJson('t')));
  });

  it('keeps the rest of the Sentry settings and the other plugins in the hash', () => {
    const out = JSON.parse(hashed(configJson()) as string);
    expect(out.plugins).toEqual(['expo-router', ['@sentry/react-native/expo', { url: 'https://de.sentry.io/', organization: 'sattvam', project: 'pheri-app' }]]);
  });

  it('leaves files and other sources untouched', () => {
    expect(fileHookTransform({ type: 'file', filePath: 'app.json' }, '{"disableAutoUpload":true}', false, 'utf8')).toBe('{"disableAutoUpload":true}');
    expect(fileHookTransform({ type: 'contents', id: 'packageJson:scripts' }, '{"a":1}', true, 'utf8')).toBe('{"a":1}');
  });
});
