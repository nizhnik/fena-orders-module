import { Text, VisuallyHidden } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';

type ExpiryCountdownProps = { expiresAt: string; onExpired: () => void };

const remainingSeconds = (expiresAt: string): number =>
  Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000));

const pad = (n: number): string => String(n).padStart(2, '0');

export const formatCountdown = (seconds: number): string => `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;

function announcementFor(previous: number, current: number): string | null {
  if (previous > 60 && current <= 60) return '1 minute left to pay';
  if (previous > 300 && current <= 300) return '5 minutes left to pay';
  return null;
}

export function ExpiryCountdown({ expiresAt, onExpired }: ExpiryCountdownProps) {
  const [seconds, setSeconds] = useState(() => remainingSeconds(expiresAt));
  const [announcement, setAnnouncement] = useState('');
  const previous = useRef(seconds);
  const expiredFired = useRef(false);
  const onExpiredRef = useRef(onExpired);
  onExpiredRef.current = onExpired;

  useEffect(() => {
    expiredFired.current = false;
    const tick = () => {
      const next = remainingSeconds(expiresAt);
      const message = announcementFor(previous.current, next);
      if (message) setAnnouncement(message);
      previous.current = next;
      setSeconds(next);
      if (next === 0 && !expiredFired.current) {
        expiredFired.current = true;
        onExpiredRef.current();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  return (
    <>
      <Text component="span" fw={600} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {formatCountdown(seconds)}
      </Text>
      <VisuallyHidden role="status" aria-live="polite">{announcement}</VisuallyHidden>
    </>
  );
}
