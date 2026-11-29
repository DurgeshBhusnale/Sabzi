'use client';
import { useEffect, useState, type ReactNode } from 'react';

/** Browser online/offline, for the offline banner on every portal page. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the real state once on mount
    setOnline(typeof navigator === 'undefined' ? true : navigator.onLine);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

export function Notice({ tone = 'info', children, action }: { tone?: 'info' | 'amber' | 'red' | 'green'; children: ReactNode; action?: ReactNode }) {
  const t = { info: 'bg-info-tint text-on-info-tint', amber: 'bg-deal-amber-tint text-deal-amber-text', red: 'bg-error-tint text-on-error-tint', green: 'bg-primary-tint text-on-primary-tint' }[tone];
  return (
    <div role="status" className={`flex items-center gap-md rounded-input px-md py-sm text-sm ${t}`}>
      <span className="flex-1">{children}</span>
      {action}
    </div>
  );
}

export function OfflineNotice({ online }: { online: boolean }) {
  return online ? null : <Notice tone="amber">You&apos;re offline. Changes need the internet; what you see may be out of date.</Notice>;
}

export function PageHead({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-md">
      <div>
        <h1 className="font-heading text-[30px] leading-[34px]">{title}</h1>
        {sub ? <p className="text-sm text-text-secondary">{sub}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-xs">{actions}</div> : null}
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: string; sub?: ReactNode }) {
  return (
    <div className="flex flex-col gap-[2px] rounded-[14px] border border-border bg-surface p-md">
      <span className="text-[12.5px] text-text-secondary">{label}</span>
      <span className="font-heading text-[26px] leading-[30px] tabular-nums">{value}</span>
      {sub ? <span className="text-xs text-text-secondary">{sub}</span> : null}
    </div>
  );
}
