import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").unique(),
  passwordHash: text("password_hash"),
  isEval: boolean("is_eval").notNull().default(false),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const profiles = pgTable(
  "profiles",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull().default(""),
    city: text("city").notNull(),
    addressLine: text("address_line").notNull().default(""),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    diet: text("diet").notNull(),
    allergens: text("allergens")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    defaultBudget: integer("default_budget"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("profiles_diet_check", sql`${table.diet} IN ('veg', 'jain', 'eggetarian', 'nonveg')`),
    check(
      "profiles_budget_check",
      sql`${table.defaultBudget} IS NULL OR ${table.defaultBudget} > 0`
    ),
  ]
);

export const tokens = pgTable(
  "tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    kind: text("kind").notNull(),
    label: text("label"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("tokens_user_id_idx").on(table.userId),
    check("tokens_kind_check", sql`${table.kind} IN ('session', 'bearer')`),
  ]
);

export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: text("email").notNull(),
    ip: text("ip").notNull().default(""),
    attemptedAt: timestamp("attempted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("login_attempts_email_time_idx").on(table.email, table.attemptedAt)]
);

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    description: text("description").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: doublePrecision("rating").notNull(),
    openHours: text("open_hours").notNull(),
    isOpen: boolean("is_open").notNull(),
    priceBand: integer("price_band").notNull(),
  },
  (table) => [
    index("restaurants_city_idx").on(table.city),
    index("restaurants_cuisine_idx").on(table.cuisine),
    check("restaurants_price_band_check", sql`${table.priceBand} BETWEEN 1 AND 4`),
  ]
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    vegType: text("veg_type").notNull(),
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: integer("spice_level").notNull(),
    allergens: text("allergens")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    price: integer("price").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    rating: doublePrecision("rating").notNull(),
  },
  (table) => [
    index("dishes_restaurant_id_idx").on(table.restaurantId),
    index("dishes_price_idx").on(table.price),
    check("dishes_veg_type_check", sql`${table.vegType} IN ('veg', 'egg', 'nonveg')`),
    check("dishes_spice_level_check", sql`${table.spiceLevel} BETWEEN 0 AND 5`),
    check("dishes_price_check", sql`${table.price} > 0`),
    check("dishes_prep_minutes_check", sql`${table.prepMinutes} > 0`),
  ]
);

export const carts = pgTable("carts", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").references(() => restaurants.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tables = pgTable(
  "tables",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    hostUserId: uuid("host_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id").references(() => restaurants.id, { onDelete: "set null" }),
    joinTokenHash: text("join_token_hash").notNull().unique(),
    status: text("status").notNull().default("open"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("tables_host_user_id_idx").on(table.hostUserId),
    check("tables_status_check", sql`${table.status} IN ('open', 'closed', 'ordered')`),
  ]
);

export const tableMembers = pgTable(
  "table_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tableId: uuid("table_id").references(() => tables.id, { onDelete: "cascade" }),
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    diet: text("diet").notNull(),
    allergens: text("allergens")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    joinTokenHash: text("join_token_hash").notNull(),
    kind: text("kind").notNull().default("guest"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("table_members_cart_id_idx").on(table.cartId),
    index("table_members_table_id_idx").on(table.tableId),
    check(
      "table_members_diet_check",
      sql`${table.diet} IN ('veg', 'jain', 'eggetarian', 'nonveg')`
    ),
    check("table_members_kind_check", sql`${table.kind} IN ('host', 'guest')`),
  ]
);

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    eaterId: uuid("eater_id").references(() => tableMembers.id, { onDelete: "cascade" }),
  },
  (table) => [
    index("cart_items_cart_id_idx").on(table.cartId),
    uniqueIndex("cart_items_unique_with_eater_idx")
      .on(table.cartId, table.dishId, table.eaterId)
      .where(sql`${table.eaterId} IS NOT NULL`),
    uniqueIndex("cart_items_unique_shared_idx")
      .on(table.cartId, table.dishId)
      .where(sql`${table.eaterId} IS NULL`),
    check("cart_items_quantity_check", sql`${table.quantity} BETWEEN 1 AND 50`),
  ]
);

export const confirmations = pgTable(
  "confirmations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    cartHash: text("cart_hash").notNull(),
    total: integer("total").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("confirmations_user_id_idx").on(table.userId),
    check("confirmations_total_check", sql`${table.total} >= 0`),
  ]
);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    total: integer("total").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    addressSnapshot: text("address_snapshot").notNull(),
    status: text("status").notNull(),
    safetyReceipt: jsonb("safety_receipt").notNull(),
    confirmationId: uuid("confirmation_id")
      .notNull()
      .unique()
      .references(() => confirmations.id),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (table) => [
    index("orders_user_id_idx").on(table.userId),
    index("orders_restaurant_id_idx").on(table.restaurantId),
    check("orders_total_check", sql`${table.total} >= 0`),
    check("orders_eta_minutes_check", sql`${table.etaMinutes} > 0`),
    check(
      "orders_status_check",
      sql`${table.status} IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')`
    ),
  ]
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    dishNameSnapshot: text("dish_name_snapshot").notNull(),
    priceSnapshot: integer("price_snapshot").notNull(),
    quantity: integer("quantity").notNull(),
    eaterId: uuid("eater_id"),
  },
  (table) => [
    index("order_items_order_id_idx").on(table.orderId),
    check("order_items_price_snapshot_check", sql`${table.priceSnapshot} > 0`),
    check("order_items_quantity_check", sql`${table.quantity} BETWEEN 1 AND 50`),
  ]
);

export const orderEvents = pgTable(
  "order_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("order_events_order_status_unique_idx").on(table.orderId, table.status),
    check(
      "order_events_status_check",
      sql`${table.status} IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')`
    ),
  ]
);

export const mcpCallLog = pgTable(
  "mcp_call_log",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tool: text("tool").notNull(),
    client: text("client").notNull().default("external"),
    ok: boolean("ok").notNull(),
    errorCode: text("error_code"),
    durationMs: integer("duration_ms").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("mcp_call_log_user_created_idx").on(table.userId, table.createdAt)]
);

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("New order"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("conversations_user_updated_idx").on(table.userId, table.updatedAt)]
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    parts: jsonb("parts").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("messages_conversation_created_idx").on(table.conversationId, table.createdAt),
    check("messages_role_check", sql`${table.role} IN ('user', 'assistant', 'system')`),
  ]
);

export const conversationState = pgTable("conversation_state", {
  conversationId: uuid("conversation_id")
    .primaryKey()
    .references(() => conversations.id, { onDelete: "cascade" }),
  pendingConfirmationId: text("pending_confirmation_id"),
  pendingCartHash: text("pending_cart_hash"),
  pendingExpiresAt: timestamp("pending_expires_at", { withTimezone: true }),
  confirmedConfirmationId: text("confirmed_confirmation_id"),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  awaitingAck: jsonb("awaiting_ack"),
  lastDishIds: jsonb("last_dish_ids")
    .notNull()
    .default(sql`'[]'::jsonb`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const llmRuns = pgTable(
  "llm_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    steps: integer("steps").notNull().default(0),
    toolCalls: integer("tool_calls").notNull().default(0),
    durationMs: integer("duration_ms").notNull().default(0),
    ok: boolean("ok").notNull(),
    errorCode: text("error_code"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("llm_runs_user_created_idx").on(table.userId, table.createdAt)]
);

export const llmDailyUsage = pgTable(
  "llm_daily_usage",
  {
    day: text("day").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    tokens: integer("tokens").notNull().default(0),
    requests: integer("requests").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.day, table.provider, table.model] })]
);

export const tableRateEvents = pgTable(
  "table_rate_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    action: text("action").notNull(),
    bucketKey: text("bucket_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("table_rate_events_lookup_idx").on(table.action, table.bucketKey, table.createdAt),
    check("table_rate_events_action_check", sql`${table.action} IN ('join', 'add')`),
  ]
);

export const voiceRateEvents = pgTable(
  "voice_rate_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("voice_rate_events_user_time_idx").on(table.userId, table.createdAt)]
);
