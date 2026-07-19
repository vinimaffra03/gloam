const mailpitUrl = process.env.GLOAM_E2E_MAILPIT_URL ?? 'http://127.0.0.1:44324';

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | undefined {
  return typeof value === 'object' && value !== null ? (value as JsonObject) : undefined;
}

async function mailpitJson(path: string): Promise<unknown> {
  const response = await fetch(`${mailpitUrl}${path}`);
  if (!response.ok) {
    throw new Error(`Mailpit ${path} returned ${response.status}. Is local Supabase running?`);
  }
  return response.json() as Promise<unknown>;
}

function messagesFrom(payload: unknown): JsonObject[] {
  if (Array.isArray(payload)) {
    return payload.flatMap((item) => {
      const object = asObject(item);
      return object ? [object] : [];
    });
  }
  const object = asObject(payload);
  const messages = object?.messages ?? object?.Messages;
  return Array.isArray(messages)
    ? messages.flatMap((item) => {
        const message = asObject(item);
        return message ? [message] : [];
      })
    : [];
}

function messageId(message: JsonObject): string | undefined {
  const value = message.ID ?? message.Id ?? message.id;
  return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;
}

function isFor(message: JsonObject, email: string): boolean {
  return JSON.stringify(message).toLowerCase().includes(email.toLowerCase());
}

function messageTimestamp(message: JsonObject): number {
  const value = message.Created ?? message.CreatedAt ?? message.Date ?? message.date;
  if (typeof value !== 'string') return 0;
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&#38;/g, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function stringValues(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(stringValues);
  const object = asObject(value);
  return object ? Object.values(object).flatMap(stringValues) : [];
}

function confirmationUrl(payload: unknown): string | undefined {
  const content = decodeHtml(stringValues(payload).join('\n'));
  const candidates = content.match(/https?:\/\/[^\s<>"']+/gi) ?? [];

  return candidates
    .map((candidate) => candidate.replace(/[),.;]+$/, ''))
    .filter((candidate) => /auth\/v1\/verify|auth\/callback|type=magiclink/i.test(candidate))
    .find((candidate) => {
      try {
        const url = new URL(candidate);
        return (
          (url.hostname === '127.0.0.1' || url.hostname === 'localhost') &&
          (url.port === '44321' || url.port === '3113')
        );
      } catch {
        return false;
      }
    });
}

export async function currentMessageIds(): Promise<Set<string>> {
  const messages = messagesFrom(await mailpitJson('/api/v1/messages?limit=50'));
  return new Set(messages.map(messageId).filter((id): id is string => id !== undefined));
}

export async function waitForMagicLink(
  email: string,
  previousIds: ReadonlySet<string>,
  timeoutMs = 20_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const messages = messagesFrom(await mailpitJson('/api/v1/messages?limit=50')).sort(
      (left, right) => messageTimestamp(right) - messageTimestamp(left),
    );
    for (const message of messages) {
      const id = messageId(message);
      if (!id || previousIds.has(id) || !isFor(message, email)) continue;

      const detail = await mailpitJson(`/api/v1/message/${encodeURIComponent(id)}`);
      const url = confirmationUrl(detail);
      if (url) return url;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(`No new magic-link email for ${email} appeared in Mailpit within ${timeoutMs}ms.`);
}
