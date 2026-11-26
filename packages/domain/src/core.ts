import { domainEvents, outboxEvents, type Transaction } from '@aether/db';
export class DomainError extends Error {
  constructor(public code: string, message: string, public status: 400 | 401 | 403 | 404 | 409 | 429 = 400) { super(message); }
}
export async function recordEvent(tx: Transaction, event: typeof domainEvents.$inferInsert) {
  const [saved] = await tx.insert(domainEvents).values(event).returning();
  await tx.insert(outboxEvents).values({ eventId: saved.id });
  return saved;
}
