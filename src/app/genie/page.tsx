"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { CartPanel, type CartViewData } from "@/components/genie/CartPanel";
import { OrderTrackerCard, type TrackerOrderSummary } from "@/components/genie/OrderTrackerCard";
import { PreviewCard, type PreviewCardData } from "@/components/genie/PreviewCard";
import { QuickOrderPanel } from "@/components/genie/QuickOrderPanel";
import { TableHostPanel } from "@/components/genie/TableHostPanel";
import { ToolTraceList, type TraceItem } from "@/components/genie/ToolTraceList";
import { VoiceBar } from "@/components/genie/VoiceBar";
import {
  detectSpeechSupport,
  pickPreferredVoice,
  summarizeReplyForSpeech,
  type SpeechLang,
} from "@/lib/voice";

interface ProfileSummary {
  user_id: string;
  name: string;
  city: string;
  diet: string;
  allergens: string[];
  default_budget: number | null;
}

interface ConversationSummary {
  id: string;
  title: string;
  updated_at: string;
}

interface SuggestionChip {
  dish_id: string;
  dish_name: string;
  restaurant_name: string;
  price: number;
  reason: string;
  prompt: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  toolTrace?: TraceItem[];
  quickReplies?: string[];
  previewData?: PreviewCardData | null;
  orderData?: TrackerOrderSummary | null;
}

export default function GeniePage() {
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [cart, setCart] = useState<CartViewData | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [liveTrace, setLiveTrace] = useState<TraceItem[]>([]);
  const [liveText, setLiveText] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [confirmedOrders, setConfirmedOrders] = useState<Record<string, string>>({});
  const [cartBusy, setCartBusy] = useState(false);
  const [quotaExhausted, setQuotaExhausted] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [mobileConvsOpen, setMobileConvsOpen] = useState(false);
  const [showQuickOrder, setShowQuickOrder] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [quickPreview, setQuickPreview] = useState<PreviewCardData | null>(null);
  const [voiceLang, setVoiceLang] = useState<SpeechLang>("en-IN");
  const [speakReplies, setSpeakReplies] = useState(false);
  const [suggestions, setSuggestions] = useState<SuggestionChip[]>([]);
  const cancelVoiceAutoSendRef = useRef<(() => void) | null>(null);
  const msgIdRef = useRef(0);
  const nextId = (prefix: string) => {
    msgIdRef.current += 1;
    return `${prefix}-${msgIdRef.current}`;
  };

  const refreshCart = useCallback(async () => {
    const res = await fetch("/api/cart");
    if (res.ok) {
      const json = (await res.json()) as { data?: CartViewData };
      setCart(json.data ?? null);
    }
  }, []);

  const refreshConversations = useCallback(async () => {
    const res = await fetch("/api/genie/conversations");
    if (res.ok) {
      const json = (await res.json()) as { data?: ConversationSummary[] };
      setConversations(json.data ?? []);
    }
  }, []);

  const openConversation = useCallback(async (id: string) => {
    setActiveConvId(id);
    setErrorBanner(null);
    const res = await fetch(`/api/genie/conversations/${id}`);
    if (!res.ok) return;
    const json = (await res.json()) as {
      data?: {
        messages?: Array<{
          id: string;
          role: string;
          parts?: {
            text?: string;
            toolTrace?: TraceItem[];
            quickReplies?: string[];
            previewData?: PreviewCardData | null;
            orderData?: { order_id?: string } | null;
          };
        }>;
      };
    };
    const loaded: ChatMessage[] = (json.data?.messages ?? [])
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({
        id: m.id,
        role: m.role as "user" | "assistant",
        text: String(m.parts?.text ?? ""),
        toolTrace: m.parts?.toolTrace,
        quickReplies: m.parts?.quickReplies,
        previewData: m.parts?.previewData ?? null,
        orderData: m.parts?.orderData ?? null,
      }));
    setMessages(loaded);
  }, []);

  const refreshSuggestions = useCallback(async () => {
    try {
      const res = await fetch("/api/suggestions");
      if (!res.ok) return;
      const json = (await res.json()) as { data?: { suggestions?: SuggestionChip[] } };
      setSuggestions((json.data?.suggestions ?? []).slice(0, 3));
    } catch {
      // Non-critical UI enhancement
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const res = await fetch("/api/profile");
        if (!res.ok) {
          if (active) setLoadingAuth(false);
          return;
        }
        const json = (await res.json()) as { data?: ProfileSummary };
        if (active && json.data) {
          setProfile(json.data);
          await Promise.all([refreshCart(), refreshConversations(), refreshSuggestions()]);
        }
      } catch {
        if (active) setErrorBanner("Could not reach server. Check your connection.");
      } finally {
        if (active) setLoadingAuth(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [refreshCart, refreshConversations, refreshSuggestions]);

  async function sendMessage(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;
    setErrorBanner(null);
    setSending(true);
    setLiveTrace([]);
    setLiveText("");

    const userMsg: ChatMessage = {
      id: nextId("tmp-u"),
      role: "user",
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");

    try {
      const res = await fetch("/api/genie/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(activeConvId ? { conversationId: activeConvId } : {}),
          message: trimmed,
        }),
      });

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as {
          error?: { code?: string; message?: string };
        };
        if (
          (res.status === 429 && errJson.error?.code === "QUOTA_EXHAUSTED") ||
          (res.status === 503 && errJson.error?.code === "GENIE_BUSY")
        ) {
          setQuotaExhausted(true);
          setShowQuickOrder(true);
        }
        setErrorBanner(errJson.error?.message ?? "Genie could not answer right now.");
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        setErrorBanner("Streaming response was empty.");
        return;
      }
      const decoder = new TextDecoder();
      let buffer = "";
      let finalPayload: {
        conversationId?: string;
        reply?: string;
        toolTrace?: TraceItem[];
        quickReplies?: string[];
        previewData?: PreviewCardData | null;
        orderData?: { order_id?: string; total?: number; eta_minutes?: number } | null;
      } | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";
        for (const chunk of chunks) {
          const eventMatch = chunk.match(/^event:\s*(.+)$/m);
          const dataMatch = chunk.match(/^data:\s*(.+)$/m);
          if (!eventMatch || !dataMatch) continue;
          const evName = eventMatch[1].trim();
          const data = JSON.parse(dataMatch[1]);
          if (evName === "trace") {
            setLiveTrace((prev) => [...prev, data as TraceItem]);
          } else if (evName === "text") {
            setLiveText(String((data as { delta?: string }).delta ?? ""));
          } else if (evName === "done") {
            finalPayload = data;
          }
        }
      }

      if (finalPayload) {
        if (finalPayload.conversationId) setActiveConvId(finalPayload.conversationId);
        setMessages((prev) => [
          ...prev,
          {
            id: nextId("tmp-a"),
            role: "assistant",
            text: finalPayload?.reply ?? "Done.",
            toolTrace: finalPayload?.toolTrace ?? [],
            quickReplies: finalPayload?.quickReplies ?? [],
            previewData: finalPayload?.previewData ?? null,
            orderData: finalPayload?.orderData ?? null,
          },
        ]);
        await Promise.all([refreshCart(), refreshConversations()]);
        if (speakReplies && finalPayload.reply && detectSpeechSupport().synthesisSupported) {
          const shortReply = summarizeReplyForSpeech(finalPayload.reply);
          if (shortReply) {
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(shortReply);
            utter.lang = voiceLang;
            const picked = pickPreferredVoice(window.speechSynthesis.getVoices(), voiceLang);
            if (picked) utter.voice = picked;
            window.speechSynthesis.speak(utter);
          }
        }
      }
    } catch {
      setErrorBanner("Network error or offline. Check your connection and try again.");
    } finally {
      setSending(false);
      setLiveTrace([]);
      setLiveText("");
    }
  }

  async function handleConfirmOrder(confirmationId: string) {
    setConfirming(true);
    setErrorBanner(null);
    try {
      if (activeConvId && !quickPreview) {
        const res = await fetch("/api/genie/confirm", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ conversationId: activeConvId, confirmationId }),
        });
        const json = (await res.json()) as {
          data?: {
            order: {
              id: string;
              restaurant_name?: string;
              status?: string;
              total: number;
              eta_minutes: number;
            };
          };
          error?: { message?: string };
        };
        if (!res.ok || !json.data) {
          setErrorBanner(json.error?.message ?? "Could not confirm order.");
          return;
        }
        const ord = json.data.order;
        setConfirmedOrders((prev) => ({ ...prev, [confirmationId]: ord.id }));
        setMessages((prev) => [
          ...prev,
          {
            id: nextId("ord"),
            role: "assistant",
            text: `Order placed! Order ID: ${ord.id} (Total ₹${ord.total}, ETA ${ord.eta_minutes} min).`,
            orderData: {
              order_id: ord.id,
              restaurant_name: ord.restaurant_name,
              status: ord.status ?? "PLACED",
              total: ord.total,
              eta_minutes: ord.eta_minutes,
            },
            quickReplies: ["Track my order"],
          },
        ]);
      } else {
        const res = await fetch("/api/orders", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ confirmation_id: confirmationId }),
        });
        const json = (await res.json()) as {
          data?: {
            id: string;
            restaurant_name?: string;
            status?: string;
            total: number;
            eta_minutes: number;
          };
          error?: { message?: string };
        };
        if (!res.ok || !json.data) {
          setErrorBanner(json.error?.message ?? "Could not place order.");
          return;
        }
        setConfirmedOrders((prev) => ({ ...prev, [confirmationId]: json.data!.id }));
        setMessages((prev) => [
          ...prev,
          {
            id: nextId("ord"),
            role: "assistant",
            text: `Order placed! Order ID: ${json.data!.id} (Total ₹${json.data!.total}, ETA ${json.data!.eta_minutes} min).`,
            orderData: {
              order_id: json.data!.id,
              restaurant_name: json.data!.restaurant_name,
              status: json.data!.status ?? "PLACED",
              total: json.data!.total,
              eta_minutes: json.data!.eta_minutes,
            },
          },
        ]);
      }
      await refreshCart();
    } catch {
      setErrorBanner("Network error placing order.");
    } finally {
      setConfirming(false);
    }
  }

  async function handleCartQty(itemId: string, nextQty: number) {
    setCartBusy(true);
    try {
      await fetch(`/api/cart/items/${itemId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ quantity: nextQty }),
      });
      await refreshCart();
    } finally {
      setCartBusy(false);
    }
  }

  async function handleCartRemove(itemId: string) {
    setCartBusy(true);
    try {
      await fetch(`/api/cart/items/${itemId}`, { method: "DELETE" });
      await refreshCart();
    } finally {
      setCartBusy(false);
    }
  }

  async function handlePreviewFromCart() {
    setCartBusy(true);
    setErrorBanner(null);
    try {
      const res = await fetch("/api/orders/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = (await res.json()) as {
        data?: PreviewCardData;
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setErrorBanner(json.error?.message ?? "Preview failed.");
        return;
      }
      setQuickPreview(json.data);
    } finally {
      setCartBusy(false);
    }
  }

  async function handleRenameSave(id: string) {
    if (!editingTitle.trim()) {
      setEditingId(null);
      return;
    }
    await fetch(`/api/genie/conversations/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: editingTitle.trim() }),
    });
    setEditingId(null);
    await refreshConversations();
  }

  async function handleDeleteConv(id: string) {
    await fetch(`/api/genie/conversations/${id}`, { method: "DELETE" });
    if (activeConvId === id) {
      setActiveConvId(null);
      setMessages([]);
    }
    await refreshConversations();
  }

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-slate-50">
        <AppHeader />
        <main className="mx-auto max-w-5xl px-4 py-10 text-sm text-slate-600">
          Loading Genie workspace...
        </main>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-slate-50">
        <AppHeader />
        <main className="mx-auto max-w-lg px-4 py-12">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <h1 className="text-xl font-bold text-slate-900">Sign in to order with Genie</h1>
            <p className="mt-2 text-sm text-slate-600">
              Genie enforces your city, diet, and allergen rules on every dish. Start a 20-second
              guest session or log in to continue.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                href="/try"
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
              >
                Try as guest
              </Link>
              <Link
                href="/login"
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Sign up
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const lastAssistantIdx = messages.map((m) => m.role).lastIndexOf("assistant");

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <AppHeader />
      <h1 className="sr-only">Twiggy Genie Chat</h1>

      {/* Enforced profile summary bar */}
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-700">Enforced profile:</span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-800">
              City: {profile.city}
            </span>
            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 font-medium text-teal-900 capitalize">
              Diet: {profile.diet}
            </span>
            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-medium text-rose-900">
              Allergens: {profile.allergens.length > 0 ? profile.allergens.join(", ") : "none"}
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-800">
              Budget: {profile.default_budget !== null ? `₹${profile.default_budget}` : "none"}
            </span>
          </div>
          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileConvsOpen((v) => !v)}
              className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700"
            >
              Chats
            </button>
            <button
              type="button"
              onClick={() => setMobileCartOpen((v) => !v)}
              className="rounded bg-teal-700 px-2.5 py-1 text-xs font-medium text-white"
            >
              Cart ({cart?.items.length ?? 0})
            </button>
          </div>
        </div>
      </div>

      {quotaExhausted && (
        <div
          role="status"
          className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs font-medium text-amber-900"
        >
          Genie is resting. You can still order with Quick Order below.
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-center text-xs font-medium text-rose-900"
        >
          {errorBanner}
        </div>
      )}

      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-4 px-4 py-4 sm:px-6 lg:grid-cols-12">
        {/* Conversation list sidebar */}
        <aside
          aria-label="Conversations"
          className={`${mobileConvsOpen ? "block" : "hidden"} space-y-3 lg:col-span-3 lg:block`}
        >
          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveConvId(null);
                  setMessages([]);
                  setQuickPreview(null);
                  setErrorBanner(null);
                }}
                className="flex-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
              >
                + New chat
              </button>
              <Link
                href="/orders"
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Orders
              </Link>
            </div>

            <ul className="mt-3 space-y-1.5">
              {conversations.length === 0 ? (
                <li className="px-1 py-2 text-xs text-slate-500">No conversations yet.</li>
              ) : (
                conversations.map((c) => (
                  <li
                    key={c.id}
                    className={`rounded-lg border p-2 text-xs ${
                      activeConvId === c.id
                        ? "border-teal-300 bg-teal-50/60"
                        : "border-transparent hover:bg-slate-50"
                    }`}
                  >
                    {editingId === c.id ? (
                      <div className="flex gap-1">
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          aria-label="Conversation title"
                          className="min-w-0 flex-1 rounded border border-slate-300 px-1.5 py-0.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameSave(c.id)}
                          className="rounded bg-teal-700 px-2 py-0.5 text-white"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setMobileConvsOpen(false);
                            void openConversation(c.id);
                          }}
                          className="min-w-0 flex-1 truncate text-left font-medium text-slate-800"
                        >
                          {c.title}
                        </button>
                        <button
                          type="button"
                          aria-label={`Rename ${c.title}`}
                          onClick={() => {
                            setEditingId(c.id);
                            setEditingTitle(c.title);
                          }}
                          className="px-1 text-[11px] text-slate-500 hover:text-slate-900"
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${c.title}`}
                          onClick={() => void handleDeleteConv(c.id)}
                          className="px-1 text-[11px] text-rose-700 hover:underline"
                        >
                          Del
                        </button>
                      </div>
                    )}
                  </li>
                ))
              )}
            </ul>
          </div>

          <button
            type="button"
            onClick={() => setShowQuickOrder((v) => !v)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-teal-700 hover:text-teal-700"
          >
            {showQuickOrder ? "Hide Quick Order" : "Open Quick Order (No LLM)"}
          </button>

          {showQuickOrder && (
            <QuickOrderPanel
              onCartUpdated={refreshCart}
              onPreviewReady={(p) => setQuickPreview(p as unknown as PreviewCardData)}
            />
          )}
        </aside>

        {/* Main chat column */}
        <section
          aria-label="Genie chat"
          className="flex min-h-[70vh] flex-col rounded-xl border border-slate-200 bg-white shadow-xs lg:col-span-6"
        >
          <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
            {messages.length === 0 && !sending && (
              <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
                <p className="font-semibold text-slate-900">Ask Genie what you want to eat</p>
                <p className="mt-1 text-xs text-slate-600">
                  Every search and cart addition checks your {profile.diet} diet and allergies in
                  server code, then previews the order for your confirmation.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {[
                    "Spicy veg under ₹300 in 30 minutes",
                    "Light lunch for today",
                    "Paneer biryani",
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => void sendMessage(sample)}
                      className="rounded-full border border-teal-200 bg-white px-3 py-1 text-xs font-medium text-teal-800 hover:bg-teal-50"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, idx) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[90%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap ${
                    m.role === "user"
                      ? "bg-teal-700 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-900"
                  }`}
                >
                  {m.text}
                </div>

                {m.role === "assistant" && m.toolTrace && m.toolTrace.length > 0 && (
                  <div className="w-full max-w-[95%]">
                    <ToolTraceList trace={m.toolTrace} />
                  </div>
                )}

                {m.role === "assistant" && m.previewData && (
                  <div className="w-full max-w-[95%]">
                    <PreviewCard
                      preview={m.previewData}
                      confirming={confirming}
                      confirmedOrderId={confirmedOrders[m.previewData.confirmation_id] ?? null}
                      onConfirm={(cid) => void handleConfirmOrder(cid)}
                      onChangeSomething={() => setInput("Change the dish or quantity: ")}
                    />
                  </div>
                )}

                {m.role === "assistant" && m.orderData?.order_id && (
                  <div className="w-full max-w-[95%]">
                    <OrderTrackerCard
                      order={m.orderData}
                      onDelivered={(ordId, restName) => {
                        setMessages((prev) => {
                          const marker = `delivered:${ordId}`;
                          if (prev.some((x) => x.id === marker)) return prev;
                          return [
                            ...prev,
                            {
                              id: marker,
                              role: "assistant",
                              text: `Your order #${ordId.slice(0, 8)} from ${restName} has been delivered! Enjoy your meal.`,
                            },
                          ];
                        });
                      }}
                    />
                  </div>
                )}

                {m.role === "assistant" &&
                  idx === lastAssistantIdx &&
                  m.quickReplies &&
                  m.quickReplies.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {m.quickReplies.map((qr) => (
                        <button
                          key={qr}
                          type="button"
                          disabled={sending}
                          onClick={() => void sendMessage(qr)}
                          className="rounded-full border border-teal-300 bg-white px-3 py-1 text-xs font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50"
                        >
                          {qr}
                        </button>
                      ))}
                    </div>
                  )}
              </div>
            ))}

            {quickPreview && (
              <PreviewCard
                preview={quickPreview}
                confirming={confirming}
                confirmedOrderId={confirmedOrders[quickPreview.confirmation_id] ?? null}
                onConfirm={(cid) => void handleConfirmOrder(cid)}
                onChangeSomething={() => setQuickPreview(null)}
              />
            )}

            {sending && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <p className="font-medium text-teal-800">Genie is working...</p>
                {liveTrace.length > 0 && <ToolTraceList trace={liveTrace} />}
                {liveText && <p className="text-sm text-slate-900">{liveText}</p>}
              </div>
            )}
          </div>

          {suggestions.length > 0 && (
            <div
              aria-label="Safe picks for right now"
              className="border-t border-slate-200 bg-slate-50/40 px-3 py-2"
            >
              <p className="mb-1 text-[11px] font-medium text-slate-600">Picked for right now</p>
              <div className="flex flex-wrap gap-1.5">
                {suggestions.map((s) => (
                  <button
                    key={s.dish_id}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendMessage(s.prompt)}
                    className="rounded-full border border-teal-200 bg-white px-2.5 py-1 text-left text-[11px] text-slate-800 hover:border-teal-600 hover:bg-teal-50 disabled:opacity-50"
                  >
                    <span className="font-semibold text-teal-900">{s.dish_name}</span>
                    <span className="text-slate-500"> · ₹{s.price}</span>
                    <span className="text-slate-500"> — {s.reason}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <VoiceBar
            lang={voiceLang}
            onChangeLang={setVoiceLang}
            speakReplies={speakReplies}
            onToggleSpeakReplies={() => {
              const next = !speakReplies;
              setSpeakReplies(next);
              if (!next && typeof window !== "undefined" && "speechSynthesis" in window) {
                window.speechSynthesis.cancel();
              }
            }}
            disabled={sending}
            onTranscriptText={(t) => setInput(t)}
            onCommitSend={(t) => void sendMessage(t)}
            registerCancelRef={(fn) => {
              cancelVoiceAutoSendRef.current = fn;
            }}
          />

          <form
            onSubmit={(e) => {
              e.preventDefault();
              cancelVoiceAutoSendRef.current?.();
              void sendMessage(input);
            }}
            className="flex gap-2 border-t border-slate-200 p-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => {
                cancelVoiceAutoSendRef.current?.();
                setInput(e.target.value);
              }}
              maxLength={2000}
              placeholder="Ask in English or Hinglish (e.g. spicy veg under ₹300), or 'yes' to confirm..."
              aria-label="Message to Genie"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              Send
            </button>
          </form>
        </section>

        {/* Live Cart + Table panel (desktop always visible, mobile drawer) */}
        <div className={`${mobileCartOpen ? "block" : "hidden"} space-y-4 lg:col-span-3 lg:block`}>
          <CartPanel
            cart={cart}
            busy={cartBusy}
            onChangeQty={(id, q) => void handleCartQty(id, q)}
            onRemove={(id) => void handleCartRemove(id)}
            onPreviewFromCart={() => void handlePreviewFromCart()}
          />
          <TableHostPanel
            city={profile.city}
            hasCartRestaurant={Boolean(cart?.restaurant)}
            onCartRefresh={() => void refreshCart()}
          />
        </div>
      </div>

      <footer className="border-t border-slate-200 bg-white px-4 py-2 text-center text-[11px] text-slate-500">
        SafeTable server-enforced ordering ·{" "}
        <a
          href="https://open-meteo.com/"
          target="_blank"
          rel="noreferrer"
          className="underline hover:text-slate-800"
        >
          Weather data by Open-Meteo.com
        </a>
      </footer>
    </div>
  );
}
