import { Button, Card, Container, Stack, Text, TextInput, Title } from '@mantine/core';
import { useState, type FormEvent } from 'react';
import { ErrorAlert } from '../../components/ErrorAlert';
import { useCustomerSession } from './useCustomerSession';

export function EmailGate() {
  const { signIn, isLoading, error } = useCustomerSession();
  const [email, setEmail] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Failures surface through `error`; nothing more to do here.
    signIn(email).catch(() => undefined);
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
      </Card>
    </Container>
  );
}
