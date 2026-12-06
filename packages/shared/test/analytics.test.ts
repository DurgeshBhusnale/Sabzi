import { describe, expect, it } from 'vitest';
import { ANALYTICS_EVENTS, APP_EVENTS, CORE_ANALYTICS_EVENTS, WEB_ONLY_ANALYTICS_EVENTS, sanitizeEventProps, scrubSensitiveText, scrubSensitiveValue } from '../src/analytics';

describe('event catalogue', () => {
  it('has 16 core events and no name shared between app and web-only lists', () => {
    expect(CORE_ANALYTICS_EVENTS).toHaveLength(16);
    for (const e of WEB_ONLY_ANALYTICS_EVENTS) expect(ANALYTICS_EVENTS).not.toContain(e);
  });
  it('names are snake_case', () => {
    for (const e of [...ANALYTICS_EVENTS, ...WEB_ONLY_ANALYTICS_EVENTS]) expect(e).toMatch(/^[a-z]+(_[a-z]+)*$/);
    expect(Object.keys(APP_EVENTS)).toEqual(ANALYTICS_EVENTS);
  });
});

describe('sanitizeEventProps', () => {
  it('drops personal keys, phone/email-looking values and free text', () => {
    expect(sanitizeEventProps({ name: 'Priya', society_name: 'Green Park', phone: 9876543210, ref: '98765 43210', contact: 'a@b.co', note: 'hi', review_text: 'x', lat: 18.5, long_text: 'y'.repeat(65), items: 3 })).toEqual({ items: 3 });
  });
  it('keeps yes/no flags even when the key mentions a personal field', () => {
    expect(sanitizeEventProps({ has_note: true, has_address: false, has_text: true, gave_mobile: true, email: null })).toEqual({ has_note: true, has_address: false, has_text: true, gave_mobile: true, email: null });
  });
  it('keeps uuids, even with an all-digit segment', () => {
    const id = '88888888-8888-4888-8888-888888888888';
    expect(sanitizeEventProps({ order_id: id, vendor_id: '22222222-2222-4222-8222-222222222222' })).toEqual({ order_id: id, vendor_id: '22222222-2222-4222-8222-222222222222' });
  });
  it('keeps the safe text keys and drops undefined', () => {
    expect(sanitizeEventProps({ item_name: 'Tomato', reason_code: 'too_far', x: undefined })).toEqual({ item_name: 'Tomato', reason_code: 'too_far' });
  });
});

describe('error-report scrubbing', () => {
  it('hides phones, emails, JWTs, bearer tokens and secret URL params', () => {
    const out = scrubSensitiveText('+91 98765 43210, 9876543210, x@y.in, Bearer t0k.en, eyJa.eyJb.sig, /cb?code=1&otp=2&ok=3');
    expect(out).toBe('[phone], [phone], [email], Bearer [redacted], [jwt], /cb?code=[redacted]&otp=[redacted]&ok=3');
  });
  it('catches URL-encoded phone numbers and emails under any parameter', () => {
    expect(scrubSensitiveText('/rest/v1/x?owner=eq.%2B919876543210&who=eq.a%40b.co')).toBe('/rest/v1/x?owner=eq.[phone]&who=[email]');
  });
  it('leaves ids alone', () => {
    expect(scrubSensitiveText('order 88888888-8888-4888-8888-888888888888 failed')).toBe('order 88888888-8888-4888-8888-888888888888 failed');
  });
  it('redacts whole personal keys in objects, not keys that merely contain the word', () => {
    expect(scrubSensitiveValue({ phone: '1', display_name: 'Ramesh', screen_name: '/home', nested: [{ access_token: 'x', count: 2 }] })).toEqual({ phone: '[redacted]', display_name: '[redacted]', screen_name: '/home', nested: [{ access_token: '[redacted]', count: 2 }] });
  });
});
