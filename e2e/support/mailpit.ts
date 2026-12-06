import type { APIRequestContext } from '@playwright/test';

const MAILPIT_URL = process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025';

type MessagesResponse = { messages: { Subject: string }[] };

/** Subjects of the most recent messages Mailpit captured. */
export async function mailSubjects(request: APIRequestContext): Promise<string[]> {
  const response = await request.get(`${MAILPIT_URL}/api/v1/messages`);
  if (!response.ok()) throw new Error(`Mailpit responded ${response.status()}`);
  const body = (await response.json()) as MessagesResponse;
  return body.messages.map((message) => message.Subject);
}
