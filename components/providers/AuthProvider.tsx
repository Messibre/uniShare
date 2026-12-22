"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { useAuthStore } from "@/lib/stores/auth-store";
import { apiClient } from "@/lib/api-client";
import { SIGNED_OUT_KEY } from "@/lib/hooks/useAuth";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setUser, setLoading } = useAuthStore();

  useEffect(() => {
    const loadUser = async () => {
      try {
        const response = await apiClient<{ user: any }>("/auth/me");
        setUser(response.user);
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    };

    loadUser();
  }, [setUser, setLoading]);

  useEffect(() => {
    if (!sessionStorage.getItem(SIGNED_OUT_KEY)) return;
    sessionStorage.removeItem(SIGNED_OUT_KEY);
    toast.success("You're signed out");
  }, []);

  return <>{children}</>;
}
