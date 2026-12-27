"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { AppHeader } from "@/components/AppHeader";

interface TokenItem {
  id: string;
  label: string | null;
  created_at: string;
  last_used_at: string | null;
  expires_at: string;
  revoked_at: string | null;
}

interface CreatedToken {
  id: string;
  label: string;
  token: string;
  expires_at: string;
}

const DEFAULT_SITE_URL = "https://twiggy-genie-sooty.vercel.app";

export default function ConnectPage() {
  const [siteUrl, setSiteUrl] = useState(DEFAULT_SITE_URL);
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [tokens, setTokens] = useState<TokenItem[]>([]);
  const [label, setLabel] = useState("");
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [createdToken, setCreatedToken] = useState<CreatedToken | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/tokens");
        if (active && typeof window !== "undefined" && window.location.origin) {
          setSiteUrl(window.location.origin);
        }
        if (res.status === 401) {
          if (active) setUnauthenticated(true);
          return;
        }
        const json = (await res.json()) as {
          data?: { tokens?: TokenItem[] };
          error?: { message?: string };
        };
        if (!res.ok || !json.data?.tokens) {
          if (active) setError(json.error?.message ?? "Failed to load tokens.");
          return;
        }
        if (active) {
          setTokens(json.data.tokens);
        }
      } catch {
        if (active) setError("Network error while loading tokens.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      setError("Could not copy to clipboard.");
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    const trimmed = label.trim();
    if (!trimmed) {
      setError("Enter a label for the token (for example, Claude Desktop).");
      return;
    }

    setCreating(true);
    setError(null);
    setCreatedToken(null);
    try {
      const res = await fetch("/api/tokens", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: trimmed }),
      });
      const json = (await res.json()) as {
        data?: CreatedToken;
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setError(json.error?.message ?? "Failed to create token.");
        return;
      }
      setCreatedToken(json.data);
      setLabel("");

      const listRes = await fetch("/api/tokens");
      const listJson = (await listRes.json()) as { data?: { tokens?: TokenItem[] } };
      if (listRes.ok && listJson.data?.tokens) {
        setTokens(listJson.data.tokens);
      }
    } catch {
      setError("Network error while creating token.");
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(id: string) {
    setRevokingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/tokens/${id}`, { method: "DELETE" });
      const json = (await res.json()) as {
        data?: { id: string; revoked_at: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setError(json.error?.message ?? "Failed to revoke token.");
        return;
      }
      setTokens((prev) =>
        prev.map((t) => (t.id === id ? { ...t, revoked_at: json.data!.revoked_at } : t))
      );
    } catch {
      setError("Network error while revoking token.");
    } finally {
      setRevokingId(null);
    }
  }

  const mcpEndpoint = `${siteUrl}/mcp`;

  const snippets = [
    {
      key: "inspector",
      title: "MCP Inspector (Streamable HTTP)",
      code: `Transport: Streamable HTTP\nURL: ${mcpEndpoint}\nHeader: Authorization: Bearer $TWIGGY_TOKEN`,
    },
    {
      key: "cursor",
      title: "Cursor (.cursor/mcp.json)",
      code: JSON.stringify(
        {
          mcpServers: {
            "twiggy-genie": {
              url: mcpEndpoint,
              headers: {
                Authorization: "Bearer ${env:TWIGGY_TOKEN}",
              },
            },
          },
        },
        null,
        2
      ),
    },
    {
      key: "claude-desktop",
      title: "Claude Desktop (via mcp-remote)",
      code: JSON.stringify(
        {
          mcpServers: {
            "twiggy-genie": {
              command: "npx",
              args: [
                "-y",
                "mcp-remote",
                mcpEndpoint,
                "--header",
                "Authorization: Bearer ${TWIGGY_TOKEN}",
              ],
            },
          },
        },
        null,
        2
      ),
    },
    {
      key: "claude-code",
      title: "Claude Code (CLI)",
      code: `claude mcp add --transport http twiggy-genie ${mcpEndpoint} --header "Authorization: Bearer $TWIGGY_TOKEN"`,
    },
  ];

  return (
    <div className="ed-shell min-h-screen">
      <AppHeader />
      <div
        className="ed-drip-divider"
        style={
          {
            "--drip-top": "#F9C623",
            "--drip-bottom": "#3FA688",
          } as React.CSSProperties
        }
        aria-hidden="true"
      />
      <section className="bg-[#3FA688] py-8 text-[#10261F]">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <p className="ed-mono inline-block rounded-full border border-[#2A1E17] bg-[#FAF5E6] px-3 py-0.5 text-[11px] font-bold tracking-[0.12em] text-[#2A1E17] uppercase">
            STREAMABLE HTTP · 12 TOOLS · v1.0.0
          </p>
          <h1 className="ed-serif mt-3 text-3xl leading-none font-black text-[#12201C] italic sm:text-5xl">
            Connect an AI Assistant
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed font-medium text-[#12201C]">
            Model Context Protocol (MCP) lets AI assistants like Claude, Cursor, and MCP Inspector
            connect to your SafeTable account over one HTTPS URL. Every tool call runs through the
            same diet, allergen, budget, and confirmation checks as the website.
          </p>
          <p className="ed-mono mt-4 inline-block rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-3.5 py-1.5 text-xs text-[#F9C623]">
            MCP Endpoint: {mcpEndpoint}
          </p>
        </div>
      </section>
      <div
        className="ed-drip-divider"
        style={
          {
            "--drip-top": "#3FA688",
            "--drip-bottom": "#FAF5E6",
          } as React.CSSProperties
        }
        aria-hidden="true"
      />

      <main className="ed-enter mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        {loading ? (
          <div className="ed-card p-6 text-sm text-[#4E3B30]">Loading tokens...</div>
        ) : unauthenticated ? (
          <div className="ed-card p-6 sm:p-8">
            <h2 className="ed-serif text-2xl font-black text-[#2A1E17] italic">
              Sign in to manage MCP tokens
            </h2>
            <p className="mt-1.5 text-sm text-[#4E3B30]">
              Create or revoke personal Bearer tokens from your signed-in SafeTable account.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                href="/login"
                className="inline-flex min-h-[42px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-6 text-sm font-semibold text-[#FAF5E6] transition hover:bg-[#3C2B22]"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="inline-flex min-h-[42px] items-center rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-6 text-sm font-semibold text-[#2A1E17] transition hover:bg-white"
              >
                Sign up
              </Link>
            </div>
          </div>
        ) : (
          <>
            {error && (
              <div
                role="alert"
                className="rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#DC2F24] px-4 py-3 text-sm font-medium text-white"
              >
                {error}
              </div>
            )}

            {createdToken && (
              <div
                role="status"
                className="rounded-[14px] border-[1.5px] border-[#2A1E17] bg-[#3FA688] p-5 text-sm text-[#10261F] shadow-[4px_4px_0_#2A1E17]"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold">
                      Token created for &ldquo;{createdToken.label}&rdquo;
                    </p>
                    <p className="text-xs">
                      Copy this token now. For security, it will never be shown again.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText("new-token", createdToken.token)}
                    className="ed-mono rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3.5 py-1.5 text-xs font-bold text-[#2A1E17] hover:bg-white"
                  >
                    {copiedKey === "new-token" ? "Copied!" : "Copy token"}
                  </button>
                </div>
                <pre className="ed-mono mt-3 overflow-x-auto rounded-[10px] border-[1.5px] border-[#2A1E17] bg-[#2A1E17] p-3 text-xs text-[#F9C623]">
                  {createdToken.token}
                </pre>
              </div>
            )}

            <section className="ed-card p-6">
              <h2 className="ed-serif text-xl font-black text-[#2A1E17] italic">Create token</h2>
              <p className="ed-mono mt-1 text-xs text-[#4E3B30]">
                Up to 5 active tokens per account. Tokens expire after 90 days (latest 31 Mar 2027).
              </p>
              <form onSubmit={handleCreate} className="mt-4 flex flex-wrap gap-3">
                <label htmlFor="token-label" className="sr-only">
                  Token label
                </label>
                <input
                  id="token-label"
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Claude Desktop"
                  maxLength={100}
                  className="min-w-[220px] flex-1 rounded-[12px] border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3.5 py-2.5 text-sm text-[#2A1E17] focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={creating}
                  className="min-h-[42px] rounded-full border-[1.5px] border-[#2A1E17] bg-[#2A1E17] px-6 py-2 text-sm font-semibold text-[#FAF5E6] transition hover:bg-[#3C2B22] disabled:opacity-50"
                >
                  {creating ? "Creating..." : "Create token"}
                </button>
              </form>
            </section>

            <section className="ed-card p-6">
              <h2 className="ed-serif text-xl font-black text-[#2A1E17] italic">Your MCP tokens</h2>
              {tokens.length === 0 ? (
                <p className="mt-3 text-sm text-[#4E3B30]">No MCP tokens created yet.</p>
              ) : (
                <ul className="mt-4 divide-y divide-[#2A1E17]/15">
                  {tokens.map((tok) => {
                    const isRevoked = tok.revoked_at !== null;
                    const isExpired = !isRevoked && new Date(tok.expires_at) <= new Date();
                    return (
                      <li
                        key={tok.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[#2A1E17]">
                              {tok.label || "Untitled token"}
                            </span>
                            <span
                              className={`ed-mono rounded-full border border-[#2A1E17] px-2.5 py-0.5 text-[11px] font-bold ${
                                isRevoked
                                  ? "bg-[#E5DEC9] text-[#4E3B30]"
                                  : isExpired
                                    ? "bg-[#F9C623] text-[#2A1E17]"
                                    : "bg-[#3FA688] text-[#10261F]"
                              }`}
                            >
                              {isRevoked ? "Revoked" : isExpired ? "Expired" : "Active"}
                            </span>
                          </div>
                          <p className="ed-mono mt-0.5 text-xs text-[#4E3B30]">
                            Created {new Date(tok.created_at).toLocaleDateString()} · Last used{" "}
                            {tok.last_used_at
                              ? new Date(tok.last_used_at).toLocaleString()
                              : "never"}{" "}
                            · Expires {new Date(tok.expires_at).toLocaleDateString()}
                          </p>
                        </div>
                        {!isRevoked && (
                          <button
                            type="button"
                            onClick={() => handleRevoke(tok.id)}
                            disabled={revokingId === tok.id}
                            className="rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3.5 py-1 text-xs font-bold text-[#B62219] transition hover:bg-[#DC2F24] hover:text-white disabled:opacity-50"
                          >
                            {revokingId === tok.id ? "Revoking..." : "Revoke"}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}

        <section className="ed-card space-y-4 p-6">
          <h2 className="ed-serif text-2xl font-black text-[#2A1E17] italic">Client setup</h2>
          <p className="ed-mono text-xs text-[#4E3B30]">
            Export your token in your shell as <code>TWIGGY_TOKEN</code> so secrets stay out of
            config files.
          </p>
          <div className="space-y-4">
            {snippets.map((item) => (
              <div
                key={item.key}
                className="rounded-[14px] border-[1.5px] border-[#2A1E17] bg-[#F9C623] p-4 shadow-[3px_3px_0_#2A1E17]"
              >
                <div className="flex items-center justify-between gap-2 pb-2.5">
                  <h3 className="ed-serif text-base font-black text-[#2A1E17] italic">
                    {item.title}
                  </h3>
                  <button
                    type="button"
                    onClick={() => copyText(item.key, item.code)}
                    className="ed-mono rounded-full border-[1.5px] border-[#2A1E17] bg-[#FAF5E6] px-3 py-1 text-xs font-bold text-[#2A1E17] hover:bg-white"
                  >
                    {copiedKey === item.key ? "Copied!" : "Copy"}
                  </button>
                </div>
                <pre className="ed-mono overflow-x-auto rounded-[10px] border-[1.5px] border-[#2A1E17] bg-[#2A1E17] p-3.5 text-xs text-[#FAF5E6]">
                  {item.code}
                </pre>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
