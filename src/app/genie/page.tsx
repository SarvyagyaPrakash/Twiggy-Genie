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
  detectSpeechLanguage,
  detectSpeechSupport,
  pickPreferredVoice,
  summarizeReplyForSpeech,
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

const LOADING_STAGES = [
  { title: "Scanning nearby kitchens", btn: "Scanning…" },
  { title: "Checking diet, allergens & budget", btn: "Checking…" },
  { title: "Matching live prep & travel ETAs", btn: "Matching…" },
  { title: "Verifying your SafeTable picks", btn: "Verifying…" },
] as const;

export default function GeniePage() {
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [cart, setCart] = useState<CartViewData | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingStage, setLoadingStage] = useState(0);
  const [liveTrace, setLiveTrace] = useState<TraceItem[]>([]);
  const [liveText, setLiveText] = useState("");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [confirmedOrders, setConfirmedOrders] = useState<Record<string, string>>({});
  const [previewErrors, setPreviewErrors] = useState<Record<string, string>>({});
  const [editingPreview, setEditingPreview] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [quotaExhausted, setQuotaExhausted] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [mobileConvsOpen, setMobileConvsOpen] = useState(false);
  const [showQuickOrder, setShowQuickOrder] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [quickPreview, setQuickPreview] = useState<PreviewCardData | null>(null);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [suggestions, setSuggestions] = useState<SuggestionChip[]>([]);
  const cancelVoiceAutoSendRef = useRef<(() => void) | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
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

  useEffect(() => {
    if (!sending) return;
    const timer = setInterval(() => {
      setLoadingStage((prev) => (prev + 1) % LOADING_STAGES.length);
    }, 1400);
    return () => clearInterval(timer);
  }, [sending]);

  useEffect(() => {
    if (messages.length === 0 && !sending) return;
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, sending, liveTrace.length]);

  async function sendMessage(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;
    const replyLangForTurn = detectSpeechLanguage(trimmed);
    setErrorBanner(null);
    setEditingPreview(false);
    if (quickPreview && confirmedOrders[quickPreview.confirmation_id]) {
      setQuickPreview(null);
    }
    setLoadingStage(0);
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
            utter.lang = replyLangForTurn;
            const picked = pickPreferredVoice(window.speechSynthesis.getVoices(), replyLangForTurn);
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

  function focusComposerForEdit(prefill = "") {
    setEditingPreview(true);
    if (prefill) {
      setInput(prefill);
    }
    requestAnimationFrame(() => {
      const el = chatInputRef.current;
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    });
  }

  async function handleConfirmOrder(confirmationId: string, fromQuickPreview = false) {
    setConfirmingId(confirmationId);
    setErrorBanner(null);
    setPreviewErrors((prev) => {
      if (!(confirmationId in prev)) return prev;
      const copy = { ...prev };
      delete copy[confirmationId];
      return copy;
    });
    try {
      if (activeConvId && !fromQuickPreview) {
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
          const errMsg = json.error?.message ?? "Could not confirm order.";
          setPreviewErrors((prev) => ({ ...prev, [confirmationId]: errMsg }));
          setErrorBanner(errMsg);
          return;
        }
        const ord = json.data.order;
        setConfirmedOrders((prev) => ({ ...prev, [confirmationId]: ord.id }));
        setEditingPreview(false);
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
          const errMsg = json.error?.message ?? "Could not place order.";
          setPreviewErrors((prev) => ({ ...prev, [confirmationId]: errMsg }));
          setErrorBanner(errMsg);
          return;
        }
        setConfirmedOrders((prev) => ({ ...prev, [confirmationId]: json.data!.id }));
        setEditingPreview(false);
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
            quickReplies: ["Track my order"],
          },
        ]);
      }
      await refreshCart();
    } catch {
      const errMsg = "Network error placing order.";
      setPreviewErrors((prev) => ({ ...prev, [confirmationId]: errMsg }));
      setErrorBanner(errMsg);
    } finally {
      setConfirmingId(null);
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
      <div className="ed-shell min-h-screen">
        <AppHeader />
        <main className="mx-auto max-w-5xl px-4 py-10 text-sm font-medium text-[#4E3B30]">
          Loading Genie workspace...
        </main>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="ed-shell min-h-screen">
        <AppHeader />
        <div
          className="ed-drip-divider"
          style={
            {
              "--drip-top": "#F9C623",
              "--drip-bottom": "#FAF5E6",
            } as React.CSSProperties
          }
          aria-hidden="true"
        />
        <main className="ed-enter mx-auto max-w-lg px-4 py-12">
          <div className="ed-card p-6 sm:p-8">
            <p className="ed-mono text-[11px] font-bold tracking-[0.12em] text-[#B62219] uppercase">
              SAFETABLE GENIE CHAT
            </p>
            <h1 className="ed-serif mt-2 text-3xl font-black text-[#2A1E17] italic">
              Sign in to order with Genie
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4E3B30]">
              Genie enforces your city, diet, and allergen rules on every dish. Start a 20-second
              guest session or log in to continue.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/try"
                className="inline-flex min-h-[42px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-5 text-sm font-semibold text-[#FAF5E6] shadow-[3px_3px_0_#2A1E17] transition hover:-translate-y-0.5 hover:bg-[#3C2B22]"
              >
                Try as guest
              </Link>
              <Link
                href="/login"
                className="inline-flex min-h-[42px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-5 text-sm font-semibold text-[#2A1E17] transition hover:bg-white"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="inline-flex min-h-[42px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#F9C623] px-5 text-sm font-semibold text-[#2A1E17] transition hover:bg-[#fbd14b]"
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
    <div className="ed-shell flex min-h-screen flex-col">
      <AppHeader />
      <h1 className="sr-only">Twiggy Genie Chat</h1>

      {/* Enforced profile summary bar */}
      <div className="border-b-[1.5px] border-[#2A1E17] bg-[#FAF5E6]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="ed-mono font-bold text-[#2A1E17] uppercase">Enforced profile:</span>
            <span className="ed-mono rounded-full border border-[#2A1E17] bg-[#F9C623] px-2.5 py-0.5 font-bold text-[#2A1E17]">
              City: {profile.city}
            </span>
            <span className="ed-mono rounded-full border border-[#2A1E17] bg-[#3FA688] px-2.5 py-0.5 font-bold text-[#10261F] capitalize">
              Diet: {profile.diet}
            </span>
            <span className="ed-mono rounded-full border border-[#2A1E17] bg-[#DC2F24] px-2.5 py-0.5 font-bold text-white">
              Allergens: {profile.allergens.length > 0 ? profile.allergens.join(", ") : "none"}
            </span>
            <span className="ed-mono rounded-full border border-[#2A1E17] bg-white px-2.5 py-0.5 font-bold text-[#2A1E17]">
              Budget: {profile.default_budget !== null ? `₹${profile.default_budget}` : "none"}
            </span>
          </div>
          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileConvsOpen((v) => !v)}
              className="rounded-full border-[1.5px] border-[#2A1E17] bg-white px-3 py-1 text-xs font-bold text-[#2A1E17]"
            >
              Chats
            </button>
            <button
              type="button"
              onClick={() => setMobileCartOpen((v) => !v)}
              className="rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-3 py-1 text-xs font-bold text-[#FAF5E6]"
            >
              Cart ({cart?.items.length ?? 0})
            </button>
          </div>
        </div>
      </div>

      {quotaExhausted && (
        <div
          role="status"
          className="border-b-[1.5px] border-[#2A1E17] bg-[#F9C623] px-4 py-2.5 text-center text-xs font-bold text-[#2A1E17]"
        >
          Genie is resting. You can still order with Quick Order below.
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="border-b-[1.5px] border-[#2A1E17] bg-[#DC2F24] px-4 py-2 text-center text-xs font-bold text-white"
        >
          {errorBanner}
        </div>
      )}

      <div className="mx-auto grid w-full max-w-7xl flex-1 gap-4 px-4 py-5 sm:px-6 lg:grid-cols-12">
        {/* Conversation list sidebar */}
        <aside
          aria-label="Conversations"
          className={`${mobileConvsOpen ? "block" : "hidden"} space-y-3 lg:col-span-3 lg:block`}
        >
          <div className="ed-card p-3.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveConvId(null);
                  setMessages([]);
                  setQuickPreview(null);
                  setErrorBanner(null);
                }}
                className="flex-1 rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-3 py-1.5 text-xs font-bold text-[#FAF5E6] transition hover:bg-[#3C2B22]"
              >
                + New chat
              </button>
              <Link
                href="/orders"
                className="rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3 py-1.5 text-xs font-bold text-[#2A1E17] hover:bg-white"
              >
                Orders
              </Link>
            </div>

            <ul className="mt-3 space-y-1.5">
              {conversations.length === 0 ? (
                <li className="px-1 py-2 text-xs text-[#4E3B30]">No conversations yet.</li>
              ) : (
                conversations.map((c) => (
                  <li
                    key={c.id}
                    className={`rounded-[10px] border p-2 text-xs ${
                      activeConvId === c.id
                        ? "border-[#2A1E17] bg-[#F9C623]"
                        : "border-transparent hover:bg-[#FAF5E6]"
                    }`}
                  >
                    {editingId === c.id ? (
                      <div className="flex gap-1">
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          aria-label="Conversation title"
                          className="min-w-0 flex-1 rounded border border-[#2A1E17] bg-white px-1.5 py-0.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameSave(c.id)}
                          className="rounded-full bg-[#2A1E17] px-2.5 py-0.5 text-[#FAF5E6]"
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
                          className="min-w-0 flex-1 truncate text-left font-bold text-[#2A1E17]"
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
                          className="px-1 text-[11px] font-medium text-[#4E3B30] hover:text-[#2A1E17]"
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${c.title}`}
                          onClick={() => void handleDeleteConv(c.id)}
                          className="px-1 text-[11px] font-bold text-[#B62219] hover:underline"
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
            className="w-full rounded-full border-[1.5px] border-[#2A1E17] bg-[#F9C623] px-3 py-2 text-xs font-bold text-[#2A1E17] shadow-[2px_2px_0_#2A1E17] transition hover:-translate-y-0.5"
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
          className="ed-card flex min-h-[70vh] flex-col overflow-hidden lg:col-span-6"
        >
          <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
            {messages.length === 0 && !sending && (
              <div className="rounded-[14px] border-[1.5px] border-[#2A1E17] bg-[#F9C623] p-5 text-sm text-[#2A1E17]">
                <p className="ed-serif text-xl font-black italic">Ask Genie what you want to eat</p>
                <p className="mt-1 text-xs font-medium text-[#4E3B30]">
                  Every search and cart addition checks your {profile.diet} diet and allergies in
                  server code, then previews the order for your confirmation.
                </p>
                <div className="mt-3.5 flex flex-wrap gap-2">
                  {[
                    "Spicy veg under ₹300 in 30 minutes",
                    "Light lunch for today",
                    "Paneer biryani",
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => void sendMessage(sample)}
                      className="rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3.5 py-1.5 text-xs font-bold text-[#2A1E17] transition hover:bg-white"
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
                  className={`max-w-[90%] rounded-[14px] border-[1.5px] border-[#2A1E17] px-4 py-2.5 text-sm whitespace-pre-wrap ${
                    m.role === "user"
                      ? "bg-[#2A1E17] font-medium text-[#FAF5E6]"
                      : "bg-[#FAF5E6] text-[#2A1E17]"
                  }`}
                >
                  {m.text}
                </div>

                {m.role === "assistant" && m.toolTrace && m.toolTrace.length > 0 && (
                  <div className="w-full max-w-[95%]">
                    <ToolTraceList trace={m.toolTrace} />
                  </div>
                )}

                {m.role === "assistant" &&
                  m.previewData &&
                  (() => {
                    const cid = m.previewData.confirmation_id;
                    let resolvedOrderId = confirmedOrders[cid] ?? null;
                    let superseded = false;
                    if (!resolvedOrderId) {
                      for (let j = idx + 1; j < messages.length; j += 1) {
                        const later = messages[j];
                        if (later.orderData?.order_id) {
                          // Only bind an order placed directly from that preview (no new preview in between).
                          resolvedOrderId = later.orderData.order_id;
                          break;
                        }
                        if (later.previewData) {
                          superseded = true;
                          break;
                        }
                      }
                    }
                    return (
                      <div className="w-full max-w-[95%]">
                        <PreviewCard
                          preview={m.previewData}
                          confirming={confirmingId === cid}
                          confirmedOrderId={resolvedOrderId}
                          superseded={superseded}
                          error={previewErrors[cid] ?? null}
                          onConfirm={(targetCid) => void handleConfirmOrder(targetCid, false)}
                          onChangeSomething={() => focusComposerForEdit()}
                        />
                      </div>
                    );
                  })()}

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
                          className="rounded-full border-[1.5px] border-[#2A1E17] bg-[#F9C623] px-3.5 py-1 text-xs font-bold text-[#2A1E17] transition hover:bg-[#fbd14b] disabled:opacity-50"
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
                confirming={confirmingId === quickPreview.confirmation_id}
                confirmedOrderId={confirmedOrders[quickPreview.confirmation_id] ?? null}
                error={previewErrors[quickPreview.confirmation_id] ?? null}
                onConfirm={(cid) => void handleConfirmOrder(cid, true)}
                onChangeSomething={() => {
                  setQuickPreview(null);
                  focusComposerForEdit();
                }}
              />
            )}

            {sending && (
              <div
                role="status"
                aria-live="polite"
                className="space-y-2.5 rounded-[14px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] p-3.5 text-xs text-[#2A1E17] shadow-[3px_3px_0_#2A1E17]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-[#2A1E17]/25 border-t-[#DC2F24] motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    <span
                      key={loadingStage}
                      className="ed-step-fade ed-serif text-sm font-black text-[#2A1E17] italic"
                    >
                      {LOADING_STAGES[loadingStage]?.title ?? LOADING_STAGES[0].title}
                    </span>
                  </div>
                  <div className="flex items-center gap-1" aria-hidden="true">
                    {LOADING_STAGES.map((stage, idx) => (
                      <span
                        key={stage.title}
                        className={`h-2 rounded-full border border-[#2A1E17] transition-all duration-300 motion-reduce:transition-none ${
                          idx === loadingStage
                            ? "w-5 bg-[#F9C623]"
                            : idx < loadingStage
                              ? "w-2 bg-[#3FA688]"
                              : "w-2 bg-white"
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full border border-[#2A1E17]/30 bg-white">
                  <div className="ed-progress-sweep h-full w-2/5 rounded-full bg-[#3FA688]" />
                </div>
                {liveTrace.length > 0 && <ToolTraceList trace={liveTrace} />}
                {liveText && <p className="text-sm text-[#2A1E17]">{liveText}</p>}
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {suggestions.length > 0 && (
            <div
              aria-label="Safe picks for right now"
              className="border-t-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3 py-2.5"
            >
              <p className="ed-mono mb-1.5 text-[10px] font-bold tracking-wider text-[#B62219] uppercase">
                Picked for right now
              </p>
              <div className="flex flex-wrap gap-1.5">
                {suggestions.map((s) => (
                  <button
                    key={s.dish_id}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendMessage(s.prompt)}
                    className="rounded-full border border-[#2A1E17] bg-white px-3 py-1 text-left text-[11px] text-[#2A1E17] transition hover:bg-[#F9C623] disabled:opacity-50"
                  >
                    <span className="font-bold">{s.dish_name}</span>
                    <span className="ed-mono text-[#4E3B30]"> · ₹{s.price}</span>
                    <span className="text-[#4E3B30]"> — {s.reason}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <VoiceBar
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

          {editingPreview && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 border-t-[1.5px] border-[#2A1E17] bg-[#F9C623] px-3 py-2 text-xs text-[#2A1E17]"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="ed-mono font-bold uppercase">What would you like to change?</span>
                {["Make it 2", "Show another dish", "Clear cart"].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendMessage(opt)}
                    className="rounded-full border border-[#2A1E17] bg-[#FAF5E6] px-2.5 py-0.5 text-[11px] font-bold text-[#2A1E17] transition hover:bg-white disabled:opacity-50"
                  >
                    {opt}
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-label="Dismiss change helper"
                onClick={() => setEditingPreview(false)}
                className="rounded-full border border-[#2A1E17] bg-white px-2 py-0.5 text-[11px] font-bold text-[#2A1E17] hover:bg-[#FAF5E6]"
              >
                ×
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              cancelVoiceAutoSendRef.current?.();
              void sendMessage(input);
            }}
            className="flex gap-2 border-t-[1.5px] border-[#2A1E17] bg-white p-3"
          >
            <input
              ref={chatInputRef}
              type="text"
              value={input}
              onChange={(e) => {
                cancelVoiceAutoSendRef.current?.();
                setInput(e.target.value);
              }}
              maxLength={2000}
              placeholder={
                editingPreview
                  ? "Type what to change (e.g. 'make it 2', 'swap to dosa', 'clear cart')..."
                  : "Ask in English or Hinglish (e.g. spicy veg under ₹300), or 'yes' to confirm..."
              }
              aria-label="Message to Genie"
              className="min-w-0 flex-1 rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-4 py-2 text-sm text-[#2A1E17] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label={sending ? "Sending message" : "Send"}
              className={`inline-flex min-w-[96px] items-center justify-center gap-2 rounded-full border-[1.5px] border-[#2A1E17] px-5 py-2 text-sm font-bold transition-all duration-300 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2A1E17] ${
                sending
                  ? "bg-[#F9C623] text-[#2A1E17] shadow-[2px_2px_0_#2A1E17]"
                  : "bg-[#2A1E17] text-[#FAF5E6] hover:bg-[#3C2B22] active:scale-[0.97] disabled:opacity-50"
              }`}
            >
              {sending ? (
                <>
                  <span
                    className="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-[#2A1E17]/30 border-t-[#2A1E17] motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  <span key={loadingStage} className="ed-step-fade ed-mono text-xs">
                    {LOADING_STAGES[loadingStage]?.btn ?? "Working…"}
                  </span>
                </>
              ) : (
                "Send"
              )}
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

      <footer className="ed-mono border-t-[1.5px] border-[#2A1E17] bg-[#F9C623] px-4 py-2.5 text-center text-[11px] font-medium text-[#2A1E17]">
        SafeTable server-enforced ordering ·{" "}
        <a
          href="https://open-meteo.com/"
          target="_blank"
          rel="noreferrer"
          className="font-bold underline"
        >
          Weather data by Open-Meteo.com
        </a>
      </footer>
    </div>
  );
}
