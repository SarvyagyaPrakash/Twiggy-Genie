import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { conversationState } from "@/server/db/schema";
import type { AwaitingAckState } from "@/server/genie/guards";
import type { TurnLimits } from "@/server/genie/fast-paths";

export interface GenieConversationState {
  conversationId: string;
  pendingConfirmationId: string | null;
  pendingCartHash: string | null;
  pendingExpiresAt: Date | null;
  confirmedConfirmationId: string | null;
  confirmedAt: Date | null;
  awaitingAck: AwaitingAckState | null;
  turnLimits?: TurnLimits | null;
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
    turnLimits: null,
    lastDishIds: [],
  };
}

interface StoredAwaitingAckPayload extends AwaitingAckState {
  __turnLimits?: TurnLimits | null;
}

function unpackAwaitingAck(raw: unknown): {
  awaitingAck: AwaitingAckState | null;
  turnLimits: TurnLimits | null;
} {
  if (!raw || typeof raw !== "object") {
    return { awaitingAck: null, turnLimits: null };
  }
  const payload = raw as StoredAwaitingAckPayload;
  const turnLimits = payload.__turnLimits ?? null;
  const { __turnLimits: _ignored, ...rest } = payload;
  void _ignored;
  const hasAck = Boolean(rest.highValue || rest.overBudget || rest.total !== undefined);
  return {
    awaitingAck: hasAck ? rest : null,
    turnLimits,
  };
}

function packAwaitingAck(
  awaitingAck: AwaitingAckState | null,
  turnLimits: TurnLimits | null
): StoredAwaitingAckPayload | null {
  if (!awaitingAck && !turnLimits) return null;
  return {
    ...(awaitingAck ?? {}),
    ...(turnLimits ? { __turnLimits: turnLimits } : {}),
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

  const unpacked = unpackAwaitingAck(row.awaitingAck);

  return {
    conversationId,
    pendingConfirmationId: row.pendingConfirmationId,
    pendingCartHash: row.pendingCartHash,
    pendingExpiresAt: row.pendingExpiresAt,
    confirmedConfirmationId: row.confirmedConfirmationId,
    confirmedAt: row.confirmedAt,
    awaitingAck: unpacked.awaitingAck,
    turnLimits: unpacked.turnLimits,
    lastDishIds: Array.isArray(row.lastDishIds) ? (row.lastDishIds as string[]) : [],
  };
}

export async function saveConversationState(state: GenieConversationState): Promise<void> {
  const db = getDb();
  const packedAck = packAwaitingAck(state.awaitingAck, state.turnLimits ?? null);
  await db
    .insert(conversationState)
    .values({
      conversationId: state.conversationId,
      pendingConfirmationId: state.pendingConfirmationId,
      pendingCartHash: state.pendingCartHash,
      pendingExpiresAt: state.pendingExpiresAt,
      confirmedConfirmationId: state.confirmedConfirmationId,
      confirmedAt: state.confirmedAt,
      awaitingAck: packedAck,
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
        awaitingAck: packedAck,
        lastDishIds: state.lastDishIds,
        updatedAt: new Date(),
      },
    });
}
