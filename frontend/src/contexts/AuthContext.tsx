import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, tokenStore } from "../services/api";
import { Me } from "../types";

type AuthState = {
  me: Me | null;
  loading: boolean;
  signIn: (token: string) => Promise<void>;
  signOut: () => void;
  refresh: () => Promise<void>;
};
const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [hasToken, setHasToken] = useState(!!tokenStore.get());
  const q = useQuery({ queryKey: ["me"], queryFn: () => api.get<Me>("/auth/me"), enabled: hasToken, retry: false });

  const signOut = useCallback(() => {
    tokenStore.clear();
    setHasToken(false);
    qc.clear();
  }, [qc]);

  useEffect(() => {
    window.addEventListener("entrenos:unauthorized", signOut);
    return () => window.removeEventListener("entrenos:unauthorized", signOut);
  }, [signOut]);

  const value = useMemo<AuthState>(
    () => ({
      me: hasToken ? q.data ?? null : null,
      loading: hasToken && q.isLoading,
      signIn: async (token) => {
        tokenStore.set(token);
        setHasToken(true);
        await qc.invalidateQueries({ queryKey: ["me"] });
        await qc.fetchQuery({ queryKey: ["me"], queryFn: () => api.get<Me>("/auth/me") });
      },
      signOut,
      refresh: async () => {
        await qc.invalidateQueries({ queryKey: ["me"] });
      },
    }),
    [hasToken, q.data, q.isLoading, qc, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth fora do AuthProvider");
  return c;
};
