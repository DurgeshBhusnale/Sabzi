import * as Sentry from '@sentry/react-native';
import type { ErrorEvent } from '@sentry/react-native';
import { initMonitoring, reportError, scrubBreadcrumb, scrubEvent, scrubText, setMonitoringUser } from '../src/lib/monitoring';
import { AppErrorException, isUnexpectedError } from '../src/lib/errors';
import { sentryPlugin } from '../app.config';
import { SENTRY } from '@sabzi/shared';

const init = Sentry.init as jest.Mock;

describe('Sentry setup', () => {
  beforeEach(() => jest.clearAllMocks());

  it('is off with an empty DSN and in development builds', () => {
    expect(initMonitoring({ dsn: '', dev: false })).toBe(false);
    expect(initMonitoring({ dsn: 'https://k@o1.ingest.sentry.io/1', dev: true })).toBe(false);
    expect(init).not.toHaveBeenCalled();
    reportError(new Error('x'), 'test');
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('starts with privacy options when a DSN is set', () => {
    expect(initMonitoring({ dsn: 'https://k@o1.ingest.sentry.io/1', dev: false })).toBe(true);
    expect(init).toHaveBeenCalledWith(expect.objectContaining({ dsn: 'https://k@o1.ingest.sentry.io/1', sendDefaultPii: false, attachScreenshot: false, attachViewHierarchy: false }));
    setMonitoringUser({ id: 'user-uuid', role: 'vendor' });
    expect(Sentry.setUser).toHaveBeenCalledWith({ id: 'user-uuid' });
    reportError(new Error('boom'), 'orders.place', { code: 'unknown' });
    expect(Sentry.captureException).toHaveBeenCalledWith(expect.any(Error), { tags: { where: 'orders.place' }, extra: { code: 'unknown' } });
  });
});

describe('scrubbing personal data from reports', () => {
  it('removes phone numbers, emails, tokens and secret URL params', () => {
    const s = scrubText('call +91 98765 43210 or 9876543210, mail ramesh@example.com, Bearer abc.def, https://x.co/cb?code=123&access_token=zzz&ok=1, eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig');
    expect(s).not.toMatch(/9876543210|98765 43210|ramesh@|abc\.def|123&|zzz|eyJhbGci/);
    expect(s).toContain('ok=1');
  });

  it('cleans an event: message, exception, request, extra, breadcrumbs and user', () => {
    const ev = scrubEvent({
      type: undefined,
      message: 'failed for 9876543210',
      exception: { values: [{ type: 'Error', value: 'email ramesh@example.com not found' }] },
      request: { url: 'https://api.x/verify?otp=123456', headers: { Authorization: 'Bearer t' }, cookies: { a: 'b' }, data: '{"phone":"+919876543210"}' },
      extra: { phone: '+919876543210', order_id: 'o1', nested: { name: 'Priya', count: 2 } },
      breadcrumbs: [{ category: 'console', message: 'debug 9876543210' }, { category: 'navigation', message: 'to /buyer/home', data: { email: 'a@b.co' } }],
      user: { id: 'user-uuid', email: 'a@b.co', ip_address: '1.2.3.4' },
    } as ErrorEvent);
    const json = JSON.stringify(ev);
    expect(json).not.toMatch(/9876543210|ramesh@|a@b\.co|123456|Priya|1\.2\.3\.4|Bearer t/);
    expect(ev.request?.headers).toBeUndefined();
    expect(ev.request?.data).toBeUndefined();
    expect(ev.extra).toEqual({ phone: '[redacted]', order_id: 'o1', nested: { name: '[redacted]', count: 2 } });
    expect(ev.breadcrumbs).toHaveLength(1);
    expect(ev.user).toEqual({ id: 'user-uuid' });
  });

  it('drops console breadcrumbs', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'x' })).toBeNull();
    expect(scrubBreadcrumb({ category: 'ui.click', message: 'tap' })).toEqual({ category: 'ui.click', message: 'tap' });
  });
});

describe('which caught errors are reported', () => {
  it('known business answers and network errors are not; unknown ones are', () => {
    expect(isUnexpectedError(new AppErrorException({ code: 'too_far', message: 'Too far' }))).toBe(false);
    expect(isUnexpectedError(new Error('Network request failed'))).toBe(false);
    expect(isUnexpectedError(new Error('something odd in the database'))).toBe(true);
  });
});

describe('build config', () => {
  it('defaults to the sattvam/pheri-app project in the EU region, and the app DSN is that project', () => {
    expect(sentryPlugin({})[1]).toMatchObject({ organization: 'sattvam', project: 'pheri-app', url: 'https://de.sentry.io/', disableAutoUpload: true });
    expect(SENTRY.appDsn).toMatch(/^https:\/\/[0-9a-f]{32}@o\d+\.ingest\.de\.sentry\.io\/\d+$/);
    expect(SENTRY.webDsn).toMatch(/^https:\/\/[0-9a-f]{32}@o\d+\.ingest\.de\.sentry\.io\/\d+$/);
  });

  it('uploads source maps only when a Sentry auth token is present', () => {
    expect(sentryPlugin({ SENTRY_ORG: 'o', SENTRY_PROJECT: 'p' })).toEqual(['@sentry/react-native/expo', expect.objectContaining({ organization: 'o', project: 'p', disableAutoUpload: true })]);
    expect(sentryPlugin({ SENTRY_AUTH_TOKEN: 't' })[1]).toMatchObject({ disableAutoUpload: false });
    expect(JSON.stringify(sentryPlugin({ SENTRY_AUTH_TOKEN: 'secret-token' }))).not.toContain('secret-token');
  });
});
