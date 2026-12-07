import { useQuery } from "@tanstack/react-query";

import { boardApi, registrationApi, userApi } from "../services/api";
import { useUserStore } from "../stores/userStore";

export function useBoardsQuery() {
  return useQuery({
    queryKey: ["boards"],
    queryFn: boardApi.getBoards,
    retry: false,
  });
}

export function useMeQuery() {
  const isAuthenticated = useUserStore((state) => state.isAuthenticated);
  return useQuery({
    queryKey: ["me"],
    queryFn: userApi.getMe,
    enabled: isAuthenticated,
    retry: false,
  });
}

export function useRegistrationOptionsQuery() {
  return useQuery({
    queryKey: ["registration-options"],
    queryFn: registrationApi.getOptions,
    staleTime: 60_000,
    refetchOnMount: "always",
  });
}

export function useConsentedPrivacyPolicyQuery(visible: boolean) {
  const isAuthenticated = useUserStore((state) => state.isAuthenticated);
  const userId = useUserStore((state) => state.userId);
  const sessionGeneration = useUserStore((state) => state.sessionGeneration);

  return useQuery({
    queryKey: ["consented-privacy-policy", userId, sessionGeneration],
    queryFn: () => registrationApi.getConsentedPrivacyPolicy(sessionGeneration),
    enabled: visible && isAuthenticated,
    retry: false,
  });
}
