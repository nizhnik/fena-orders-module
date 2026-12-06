import { Button, Group, Paper, Slider, Stack, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useMatch } from 'react-router-dom';
import { useDevOrderTool, useDevSettings, useUpdateDevSettings } from '../../api/dev';

type Rate = 'emailFailureRate' | 'refundFailureRate';
const RATES: { name: Rate; label: string }[] = [
  { name: 'emailFailureRate', label: 'Email failure rate' },
  { name: 'refundFailureRate', label: 'Refund failure rate' },
];

/**
 * Dev builds, or production builds made with VITE_DEV_TOOLS=true (the docker compose demo).
 * The server stays the real gate: /dev/* routes 404 unless enabled, and then nothing renders.
 */
const devToolsBuild = (): boolean => import.meta.env.DEV || import.meta.env.VITE_DEV_TOOLS === 'true';

/** Rendered when this is a dev-tools build and GET /dev/settings succeeds. */
export function DevPanel() {
  const [opened, { toggle }] = useDisclosure(false);
  const settings = useDevSettings(devToolsBuild());
  const update = useUpdateDevSettings();
  const orderId = useMatch('/orders/:id')?.params.id;
  const tool = useDevOrderTool(orderId);
  if (!settings.data) return null;

  return (
    <>
      <Button size="compact-xs" variant="subtle" color="grape" onClick={toggle} aria-expanded={opened}>Dev tools</Button>
      {opened && (
        <Paper withBorder shadow="md" p="sm" w={260} style={{ position: 'fixed', top: 64, right: 12, zIndex: 300 }}>
          <Stack gap="xs">
            {RATES.map(({ name, label }) => (
              <div key={name}>
                <Text size="xs">{label}</Text>
                <Slider min={0} max={1} step={0.1} label={(value) => `${Math.round(value * 100)}%`} value={settings.data[name]}
                  onChangeEnd={(value) => update.mutate({ [name]: value })} />
              </div>
            ))}
            {orderId && (
              <Group gap="xs">
                <Button size="compact-xs" variant="light" loading={tool.isPending} onClick={() => tool.mutate('expire')}>Expire now</Button>
                <Button size="compact-xs" variant="light" loading={tool.isPending} onClick={() => tool.mutate('late-approval')}>Simulate late approval</Button>
              </Group>
            )}
          </Stack>
        </Paper>
      )}
    </>
  );
}
