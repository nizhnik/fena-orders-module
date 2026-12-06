import { Button, Group, Modal, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';

type ConfirmActionProps = {
  label: string;
  confirmText: string;
  onConfirm: () => void;
  loading?: boolean;
  color?: string;
};

export function ConfirmAction({ label, confirmText, onConfirm, loading = false, color }: ConfirmActionProps) {
  const [opened, { open, close }] = useDisclosure(false);
  return (
    <>
      <Button color={color} variant="light" onClick={open}>{label}</Button>
      <Modal opened={opened} onClose={close} title={label} centered>
        <Text mb="lg">{confirmText}</Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={close}>Keep as it is</Button>
          <Button color={color} loading={loading} onClick={() => { onConfirm(); close(); }}>{label}</Button>
        </Group>
      </Modal>
    </>
  );
}
