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
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <AppHeader />
      <main className="mx-auto max-w-4xl space-y-6 px-6 py-10">
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h1 className="text-2xl font-bold text-slate-900">Connect an AI Assistant</h1>
          <p className="mt-2 text-sm text-slate-600">
            Model Context Protocol (MCP) lets AI assistants like Claude, Cursor, and MCP Inspector
            connect to your SafeTable account over one HTTPS URL. Every tool call runs through the
            same diet, allergen, budget, and confirmation checks as the website.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            MCP Endpoint: <code className="rounded bg-slate-100 px-1.5 py-0.5">{mcpEndpoint}</code>
          </p>
        </section>

        {loading ? (
          <p className="text-sm text-slate-600">Loading tokens...</p>
        ) : unauthenticated ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-lg font-semibold text-slate-900">Sign in to manage MCP tokens</h2>
            <p className="mt-1 text-sm text-slate-600">
              Create or revoke personal Bearer tokens from your signed-in SafeTable account.
            </p>
            <div className="mt-4 flex gap-3">
              <Link
                href="/login"
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:border-teal-700"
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
                className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            {createdToken && (
              <div
                role="status"
                className="rounded-xl border border-teal-300 bg-teal-50 p-5 text-sm text-teal-950"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold">
                      Token created for &ldquo;{createdToken.label}&rdquo;
                    </p>
                    <p className="text-xs text-teal-800">
                      Copy this token now. For security, it will never be shown again.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText("new-token", createdToken.token)}
                    className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                  >
                    {copiedKey === "new-token" ? "Copied!" : "Copy token"}
                  </button>
                </div>
                <pre className="mt-3 overflow-x-auto rounded-lg bg-white p-3 font-mono text-xs text-slate-900">
                  {createdToken.token}
                </pre>
              </div>
            )}

            <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="text-lg font-semibold text-slate-900">Create token</h2>
              <p className="mt-1 text-xs text-slate-500">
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
                  className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                >
                  {creating ? "Creating..." : "Create token"}
                </button>
              </form>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="text-lg font-semibold text-slate-900">Your MCP tokens</h2>
              {tokens.length === 0 ? (
                <p className="mt-3 text-sm text-slate-600">No MCP tokens created yet.</p>
              ) : (
                <ul className="mt-4 divide-y divide-slate-200">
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
                            <span className="font-medium text-slate-900">
                              {tok.label || "Untitled token"}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                                isRevoked
                                  ? "bg-slate-100 text-slate-600"
                                  : isExpired
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-teal-50 text-teal-800"
                              }`}
                            >
                              {isRevoked ? "Revoked" : isExpired ? "Expired" : "Active"}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">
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
                            className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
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

        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900">Client setup</h2>
          <p className="text-xs text-slate-500">
            Export your token in your shell as <code>TWIGGY_TOKEN</code> so secrets stay out of
            config files.
          </p>
          <div className="space-y-4">
            {snippets.map((item) => (
              <div key={item.key} className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                  <button
                    type="button"
                    onClick={() => copyText(item.key, item.code)}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-teal-700 hover:text-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                  >
                    {copiedKey === item.key ? "Copied!" : "Copy"}
                  </button>
                </div>
                <pre className="mt-2 overflow-x-auto text-xs text-slate-800">{item.code}</pre>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
