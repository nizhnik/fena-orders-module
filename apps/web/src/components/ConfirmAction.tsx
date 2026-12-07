import { Button, Group, Modal, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useEffect, useRef, useState } from 'react';

type ConfirmActionProps = {
  label: string;
  confirmText: string;
  onConfirm: () => void;
  loading?: boolean;
  color?: string;
  /** Trigger button style; the modal's confirm button is always filled. */
  variant?: 'filled' | 'light' | 'default' | 'outline';
  fullWidth?: boolean;
  size?: 'sm' | 'md';
};

export function ConfirmAction({ label, confirmText, onConfirm, loading = false, color, variant = 'light', fullWidth, size }: ConfirmActionProps) {
  const [opened, { open, close }] = useDisclosure(false);
  const [confirmed, setConfirmed] = useState(false);

  // Stay open while the action runs; close when `loading` goes true -> false after a confirm.
  const wasLoading = useRef(false);
  useEffect(() => {
    if (wasLoading.current && !loading && confirmed) {
      setConfirmed(false);
      close();
    }
    wasLoading.current = loading;
  }, [confirmed, loading, close]);

  const handleConfirm = () => {
    setConfirmed(true);
    onConfirm();
  };

  return (
    <>
      <Button color={color} variant={variant} fullWidth={fullWidth} size={size} onClick={open} disabled={loading}>{label}</Button>
      <Modal opened={opened} onClose={loading ? () => undefined : close} title={label} centered closeOnClickOutside={!loading}>
        <Text mb="lg">{confirmText}</Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={close} disabled={loading}>Keep as it is</Button>
          <Button color={color} loading={loading} disabled={loading} onClick={handleConfirm}>{label}</Button>
        </Group>
      </Modal>
    </>
  );
}
