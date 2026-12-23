import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { conversationState } from "@/server/db/schema";
import type { AwaitingAckState } from "@/server/genie/guards";

export interface GenieConversationState {
  conversationId: string;
  pendingConfirmationId: string | null;
  pendingCartHash: string | null;
  pendingExpiresAt: Date | null;
  confirmedConfirmationId: string | null;
  confirmedAt: Date | null;
  awaitingAck: AwaitingAckState | null;
  lastDishIds: string[];
}

export function emptyConversationState(conversationId: string): GenieConversationState {
  return {
    conversationId,
    pendingConfirmationId: null,
    pendingCartHash: null,
    pendingExpiresAt: null,
    confirmedConfirmationId: null,
    confirmedAt: null,
    awaitingAck: null,
    lastDishIds: [],
  };
}

export async function loadConversationState(
  conversationId: string
): Promise<GenieConversationState> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(conversationState)
    .where(eq(conversationState.conversationId, conversationId))
    .limit(1);

  if (!row) return emptyConversationState(conversationId);

  return {
    conversationId,
    pendingConfirmationId: row.pendingConfirmationId,
    pendingCartHash: row.pendingCartHash,
    pendingExpiresAt: row.pendingExpiresAt,
    confirmedConfirmationId: row.confirmedConfirmationId,
    confirmedAt: row.confirmedAt,
    awaitingAck: (row.awaitingAck as AwaitingAckState | null) ?? null,
    lastDishIds: Array.isArray(row.lastDishIds) ? (row.lastDishIds as string[]) : [],
  };
}

export async function saveConversationState(state: GenieConversationState): Promise<void> {
  const db = getDb();
  await db
    .insert(conversationState)
    .values({
      conversationId: state.conversationId,
      pendingConfirmationId: state.pendingConfirmationId,
      pendingCartHash: state.pendingCartHash,
      pendingExpiresAt: state.pendingExpiresAt,
      confirmedConfirmationId: state.confirmedConfirmationId,
      confirmedAt: state.confirmedAt,
      awaitingAck: state.awaitingAck,
      lastDishIds: state.lastDishIds,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: conversationState.conversationId,
      set: {
        pendingConfirmationId: state.pendingConfirmationId,
        pendingCartHash: state.pendingCartHash,
        pendingExpiresAt: state.pendingExpiresAt,
        confirmedConfirmationId: state.confirmedConfirmationId,
        confirmedAt: state.confirmedAt,
        awaitingAck: state.awaitingAck,
        lastDishIds: state.lastDishIds,
        updatedAt: new Date(),
      },
    });
}
