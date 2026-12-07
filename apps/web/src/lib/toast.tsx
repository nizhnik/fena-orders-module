import { notifications } from '@mantine/notifications';
import { IconCheck, IconInfoCircle } from '@tabler/icons-react';
import type { ReactNode } from 'react';

/**
 * Short-lived confirmation of a user action (a "toast"). Not to be confused with a Notification,
 * which in this codebase is an email record (see docs/glossary.md).
 */
export type Toast = { title: string; message?: ReactNode; tone?: 'success' | 'info'; id?: string };

const TONES = {
  success: { color: 'green', icon: <IconCheck size={18} /> },
  info: { color: 'yellow', icon: <IconInfoCircle size={18} /> },
} as const;

export const TOAST_AUTO_CLOSE_MS = 4000;

/**
 * A toast with an `id` replaces the previous one with the same id instead of stacking. Announced as a
 * polite `status` (Mantine's default `alert` would interrupt screen-reader users for a mere confirmation).
 */
export function showToast({ title, message, tone = 'success', id }: Toast): void {
  if (id) notifications.hide(id);
  notifications.show({
    id, title, message: message ?? '', autoClose: TOAST_AUTO_CLOSE_MS, withBorder: true, role: 'status', ...TONES[tone],
  });
}
