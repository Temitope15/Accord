"use client";

// Wallet connection (wagmi + RainbowKit) and Sign-In with Ethereum (EIP-4361) against our own API.
// Flow: "Connect" opens RainbowKit's wallet list → the wallet connects → RainbowKit asks the user to sign
// our sign-in message (free, no gas) → /api/auth/verify sets the session cookie.
import "@rainbow-me/rainbowkit/styles.css";
import {
  RainbowKitAuthenticationProvider,
  RainbowKitProvider,
  createAuthenticationAdapter,
  lightTheme,
  useConnectModal,
  type AuthenticationStatus,
} from "@rainbow-me/rainbowkit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { createSiweMessage } from "viem/siwe";
import { WagmiProvider, useAccount, useDisconnect } from "wagmi";
import { wagmiConfig } from "@/lib/wagmi";
import type { Session, User } from "@/lib/types";

interface AuthContextValue {
  /** Signed-in wallet (lowercase), or null. */
  address: string | null;
  /** Profile; null until onboarding is finished. */
  user: User | null;
  /** True until the first /api/me check has returned. */
  loading: boolean;
  error: string | null;
  /** Opens the wallet modal (connect, then sign the sign-in message). */
  signIn: () => void;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const queryClient = new QueryClient();

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status}).`);
  return body as T;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>{children}</SessionProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

function SessionProvider({ children }: { children: React.ReactNode }) {
  const account = useAccount();
  const { disconnectAsync } = useDisconnect();
  const [session, setSession] = useState<Session>({ address: null, user: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setSession(await api<Session>("/api/me"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const endSession = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setSession({ address: null, user: null });
  }, []);

  // The session belongs to one wallet: switching to another account in the wallet signs you out.
  useEffect(() => {
    if (session.address && account.address && account.address.toLowerCase() !== session.address) {
      void endSession();
    }
  }, [account.address, session.address, endSession]);

  const adapter = useMemo(
    () =>
      createAuthenticationAdapter({
        getNonce: async () => {
          setError(null);
          return (await api<{ nonce: string }>("/api/auth/nonce")).nonce;
        },
        createMessage: ({ nonce, address, chainId }) => {
          const now = new Date();
          return createSiweMessage({
            domain: window.location.host,
            address,
            statement: "Sign in to Accord. This is free: it doesn't send a transaction or cost gas.",
            uri: window.location.origin,
            version: "1",
            chainId,
            nonce,
            issuedAt: now,
            expirationTime: new Date(now.getTime() + 10 * 60 * 1000),
          });
        },
        verify: async ({ message, signature }) => {
          try {
            setSession(await api<Session>("/api/auth/verify", { method: "POST", body: JSON.stringify({ message, signature }) }));
            return true;
          } catch (err) {
            setError(err instanceof Error ? err.message : "Sign-in failed. Please try again.");
            return false;
          }
        },
        signOut: endSession,
      }),
    [endSession]
  );

  const status: AuthenticationStatus = loading ? "loading" : session.address ? "authenticated" : "unauthenticated";

  const signOut = useCallback(async () => {
    await endSession();
    await disconnectAsync().catch(() => undefined);
  }, [endSession, disconnectAsync]);

  return (
    <RainbowKitAuthenticationProvider adapter={adapter} status={status}>
      <RainbowKitProvider
        appInfo={{ appName: "Accord" }}
        modalSize="compact"
        theme={lightTheme({ accentColor: "#05c92f", accentColorForeground: "#0f0f0f", borderRadius: "large" })}
      >
        <SessionContext session={session} loading={loading} error={error} refresh={refresh} signOut={signOut}>
          {children}
        </SessionContext>
      </RainbowKitProvider>
    </RainbowKitAuthenticationProvider>
  );
}

/** Lives inside RainbowKitProvider so it can open the connect / sign-in modal. */
function SessionContext({
  children,
  session,
  loading,
  error,
  refresh,
  signOut,
}: {
  children: React.ReactNode;
  session: Session;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}) {
  const { openConnectModal } = useConnectModal();
  const value: AuthContextValue = {
    address: session.address,
    user: session.user,
    loading,
    error,
    signIn: () => openConnectModal?.(),
    signOut,
    refresh,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider.");
  return ctx;
}
