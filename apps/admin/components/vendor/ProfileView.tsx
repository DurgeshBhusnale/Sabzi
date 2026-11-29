'use client';
import { useState } from 'react';
import { emailSchema, nameSchema, phoneLocalSchema } from '@sabzi/shared/schemas';
import { Button, Card, Confirm, Field, Input } from '../ui';
import { Notice } from './ui';
import { BusinessDetailsForm, type DetailsInput } from './SignupForms';
import { friendly } from '../../lib/vendor/strings';
import type { MyAccount, MyVendor } from '../../lib/vendor/api';

export type NotifyPrefs = { arrival: boolean; deals: boolean; replies: boolean; vendor_requests: boolean; vendor_ratings: boolean };
export type ProfileDeps = {
  saveDetails: (d: DetailsInput) => Promise<void>;
  saveName: (name: string) => Promise<void>;
  savePhone: (phone: string) => Promise<void>;
  sendEmailCode: (email: string) => Promise<void>;
  verifyEmail: (email: string, code: string) => Promise<void>;
  setPref: (key: keyof NotifyPrefs, value: boolean) => Promise<void>;
  deleteAccount: () => Promise<void>;
};

/** Profile: business details, name, mobile, email, phone-app alerts and account delete (same as the app's Me and Settings). */
export function ProfileView({ vendor, account, prefs, deps }: { vendor: MyVendor; account: MyAccount; prefs: NotifyPrefs | null; deps: ProfileDeps }) {
  const [msg, setMsg] = useState<{ t: string; tone: 'green' | 'red' } | null>(null);
  const [name, setName] = useState(account.name ?? '');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [p, setP] = useState<NotifyPrefs | null>(prefs);
  const [deleting, setDeleting] = useState(false);
  const run = async (fn: () => Promise<void>, ok: string) => {
    setMsg(null);
    try {
      await fn();
      setMsg({ t: ok, tone: 'green' });
      return true;
    } catch (e) {
      setMsg({ t: friendly(e), tone: 'red' });
      return false;
    }
  };
  const check = <T,>(r: { success: true; data: T } | { success: false; error: { issues: { message: string }[] } }) => {
    if (!r.success) setMsg({ t: r.error.issues[0]!.message, tone: 'red' });
    return r.success ? r.data : null;
  };
  return (
    <div className="flex flex-col gap-lg">
      {msg ? <Notice tone={msg.tone}>{msg.t}</Notice> : null}
      <Card className="flex flex-col gap-md">
        <h2 className="font-heading text-xl italic">Business details</h2>
        <BusinessDetailsForm vendor={vendor} onSave={(d) => run(() => deps.saveDetails(d), 'Business details saved').then(() => undefined)} />
      </Card>
      <div className="grid grid-cols-2 gap-lg">
        <Card className="flex flex-col gap-sm">
          <h2 className="font-heading text-xl italic">You</h2>
          <Field label="Your name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <div><Button variant="secondary" onClick={() => { const n = check(nameSchema.safeParse(name)); if (n) void run(() => deps.saveName(n), 'Name saved'); }}>Save name</Button></div>
          <Field label={`Mobile number${account.phone_last4 ? ` (now ends in ${account.phone_last4})` : ''}`}><Input inputMode="numeric" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="New 10-digit number" /></Field>
          <div><Button variant="secondary" onClick={() => { const n = check(phoneLocalSchema.safeParse(phone.replace(/\D/g, ''))); if (n) void run(() => deps.savePhone(n), 'Mobile number saved').then((ok) => ok && setPhone('')); }}>Save number</Button></div>
        </Card>
        <Card className="flex flex-col gap-sm">
          <h2 className="font-heading text-xl italic">Email</h2>
          <p className="text-sm text-text-secondary">{account.email ? `Signed-in email: ${account.email}` : 'No email yet. Add one to sign in with a code.'}{account.pending_email ? ` Waiting for the code sent to ${account.pending_email}.` : ''}</p>
          {!codeSent ? (
            <>
              <Field label={account.email ? 'New email' : 'Email'}><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
              <div><Button variant="secondary" onClick={() => { const e = check(emailSchema.safeParse(email)); if (e) void run(() => deps.sendEmailCode(e), `Code sent to ${e}`).then((ok) => ok && setCodeSent(true)); }}>Send code</Button></div>
            </>
          ) : (
            <>
              <Field label="6-digit code"><Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>
              <div><Button disabled={code.length !== 6} onClick={() => void run(() => deps.verifyEmail(email.trim().toLowerCase(), code), 'Email saved').then((ok) => ok && setCodeSent(false))}>Verify</Button></div>
            </>
          )}
        </Card>
      </div>
      <Card className="flex flex-col gap-sm">
        <h2 className="font-heading text-xl italic">Phone app alerts</h2>
        <p className="text-sm text-text-secondary">Push notifications on your phone. The web shows new orders while this tab is open.</p>
        {p ? ([['vendor_requests', 'New orders'], ['vendor_ratings', 'New ratings']] as const).map(([k, label]) => (
          <label key={k} className="flex items-center gap-xs text-sm">
            <input type="checkbox" className="h-4 w-4" aria-label={label} checked={p[k]} onChange={(e) => { const v = e.target.checked; setP({ ...p, [k]: v }); deps.setPref(k, v).catch((err) => { setP({ ...p, [k]: !v }); setMsg({ t: friendly(err), tone: 'red' }); }); }} />
            {label}
          </label>
        )) : null}
      </Card>
      <Card className="flex flex-col gap-sm">
        <h2 className="font-heading text-xl italic">Delete account</h2>
        <p className="text-sm text-text-secondary">Your shop, items and photos are removed and buyers stop seeing you. Past orders keep your shop name for the buyers&apos; records.</p>
        <div><Button variant="destructive" onClick={() => setDeleting(true)}>Delete my account</Button></div>
      </Card>
      <Confirm open={deleting} title="Delete your account?" body="This can’t be undone. Open orders are rejected and your followers lose you." confirmLabel="Delete account" destructive
        onCancel={() => setDeleting(false)} onConfirm={async () => { setDeleting(false); await run(deps.deleteAccount, 'Account deleted'); }} />
    </div>
  );
}
