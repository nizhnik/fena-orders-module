import { Button, Card, Container, Divider, Stack, Text, TextInput, Title } from '@mantine/core';
import { useState, type FormEvent } from 'react';
import { ErrorAlert } from '../../components/ErrorAlert';
import { isDevToolsBuild } from '../../lib/dev-tools';
import { DEMO_CUSTOMERS } from './demo-customers';
import { useCustomerSession } from './useCustomerSession';

export function EmailGate() {
  const { signIn, isLoading, error } = useCustomerSession();
  const [email, setEmail] = useState('');

  // Failures surface through `error`; nothing more to do here.
  const signInAs = (address: string) => void signIn(address).catch(() => undefined);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    signInAs(email);
  };

  return (
    <Container size="xs" pt="xl">
      <Card withBorder padding="lg">
        <form onSubmit={submit}>
          <Stack>
            <Title order={1} size="h2">Welcome to Fena Shop</Title>
            <Text c="dimmed">Enter your email to see your catalogue, prices and coupons.</Text>
            <TextInput
              label="Email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.currentTarget.value)}
            />
            {error && <ErrorAlert error={error} />}
            <Button type="submit" loading={isLoading}>Continue</Button>
          </Stack>
        </form>
        {isDevToolsBuild() && <DemoCustomers disabled={isLoading} onPick={signInAs} />}
      </Card>
    </Container>
  );
}

function DemoCustomers({ disabled, onPick }: { disabled: boolean; onPick: (email: string) => void }) {
  return (
    <Stack gap="xs" mt="md">
      <Divider label="Or sign in as a demo customer" labelPosition="center" />
      {DEMO_CUSTOMERS.map((demo) => (
        <Button key={demo.email} variant="default" disabled={disabled} onClick={() => onPick(demo.email)}
          justify="space-between" rightSection={<Text size="xs" c="dimmed">{demo.description}</Text>}>
          {demo.email}
        </Button>
      ))}
    </Stack>
  );
}
