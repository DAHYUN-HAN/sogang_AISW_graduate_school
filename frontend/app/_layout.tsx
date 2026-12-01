import { useFonts } from "expo-font";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { router, Stack, useNavigationContainerRef, usePathname } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Platform, StyleSheet, useWindowDimensions, View } from "react-native";

import NotificationBootstrap from "../components/NotificationBootstrap";
import UsageTracking from "../components/UsageTracking";
import { useMemberWebFrame } from "../utils/adminMain";
import AppNetworkError from "../components/AppNetworkError";
import StatusBarScrim from "../components/StatusBarScrim";
import KeyboardViewport from "../components/KeyboardViewport";
import { useUserStore } from "../stores/userStore";
import { HOME_TAB_ROUTE } from "../utils/appRoutes";
import { APP_FONTS } from "../utils/fontAssets";
import { appFontStyle, applyWebFontSmoothing } from "../utils/fonts";
import { isAdminUser } from "../utils/permissions";
import { postIdFromWebEntry, PostLinkContinuationContext, takeLoginContinuation, type LoginContinuation } from "../utils/postLinkContinuation";
import { MINIMUM_SPLASH_DURATION_MS, shouldShowSplash } from "../utils/splash";
import { registerTabNavigationContainer } from "../utils/tabNavigation";

// Keep the native launch screen until the ready navigator has laid out.
if (Platform.OS !== "web") {
  void SplashScreen.preventAutoHideAsync();
}

applyWebFontSmoothing();

// iOS 기본 가장자리 스와이프 뒤로가기는 켜둔다. 예전에 이 제스처가 오작동한 건
// 마이페이지 서랍이 같은 구역에 자체 PanResponder를 걸어 다퉜기 때문이고,
// 그 자체 제스처를 없애서 해결했다. gestureEnabled를 끄지 말 것.
export default function RootLayout() {
  const [minimumSplashDurationElapsed, setMinimumSplashDurationElapsed] = useState(false);
  const { width } = useWindowDimensions();
  const [fontsLoaded] = useFonts(APP_FONTS);
  const isAuthenticated = useUserStore((state) => state.isAuthenticated);
  const hasHydrated = useUserStore((state) => state.hasHydrated);
  const hydrateSession = useUserStore((state) => state.hydrateSession);
  const user = useUserStore((state) => state.user);
  const sessionKey = isAuthenticated && user ? `${user.id}:${user.role}` : "guest";
  // A new principal must never inherit private post data or signed media URLs.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the principal intentionally controls the cache lifetime.
  const queryClient = useMemo(() => new QueryClient(), [sessionKey]);
  const isAdmin = isAdminUser(user);
  const isWeb = Platform.OS === "web";
  const pendingLogin = useRef<LoginContinuation | null>(null);
  const [initialSharedPostId, setInitialSharedPostId] = useState(() => {
    if (!isWeb || isAuthenticated || typeof window === "undefined") return null;
    return postIdFromWebEntry(window.location.pathname, window.location.search);
  });
  const pathname = usePathname();
  const useWebFrame = useMemberWebFrame(Platform.OS, width, pathname, isAdmin);
  const navigationContainerRef = useNavigationContainerRef();

  useEffect(() => {
    registerTabNavigationContainer(navigationContainerRef);
  }, [navigationContainerRef]);

  useEffect(() => {
    if (!isAuthenticated) return;
    setInitialSharedPostId(null);
    if (!pendingLogin.current) return;

    const finishLoginNavigation = () => {
      const session = useUserStore.getState();
      if (!session.isAuthenticated || !pendingLogin.current || !navigationContainerRef.isReady()) return;
      const navigationState = navigationContainerRef.getRootState();
      const rootStack = navigationState?.routes[navigationState.index]?.state;
      const continuation = takeLoginContinuation(pendingLogin, session.sessionGeneration, rootStack?.routeNames?.includes("(tabs)") === true);
      if (!continuation) return;
      const { postId } = continuation;
      router.replace(postId ? { pathname: "/board/post/[postId]", params: { postId } } : HOME_TAB_ROUTE);
    };

    // The new session key remounts Stack. Wait for its protected tabs to be available.
    const unsubscribe = navigationContainerRef.addListener("state", finishLoginNavigation);
    finishLoginNavigation();
    return unsubscribe;
  }, [isAuthenticated, navigationContainerRef]);

  useEffect(() => () => queryClient.clear(), [queryClient]);

  useEffect(() => {
    void hydrateSession();
  }, [hydrateSession]);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      setMinimumSplashDurationElapsed(true);
    }, MINIMUM_SPLASH_DURATION_MS);

    return () => clearTimeout(timeoutId);
  }, []);

  if (
    shouldShowSplash({
      hasHydrated,
      fontsLoaded,
      minimumDurationElapsed: minimumSplashDurationElapsed,
    })
  ) {
    // Replaying the full-screen artwork changes the native logo's size on launch.
    if (!isWeb) return null;

    return (
      <View style={styles.splash}>
        <Image source={require("../assets/splash-logo.png")} resizeMode="contain" style={styles.splashLogo} />
      </View>
    );
  }

  return (
    <QueryClientProvider key={sessionKey} client={queryClient}>
      <View
        style={[styles.viewport, useWebFrame ? styles.webViewport : null]}
        onLayout={isWeb ? undefined : SplashScreen.hide}
      >
        <KeyboardViewport style={[styles.appShell, useWebFrame ? styles.webAppShell : null]}>
          <StatusBar style="dark" />
          <NotificationBootstrap />
          <UsageTracking />
          <PostLinkContinuationContext.Provider value={pendingLogin}>
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: "#ffffff" },
                headerTitleStyle: { color: "#111827", ...appFontStyle("900") },
                contentStyle: { backgroundColor: "#FFFFFF" },
                statusBarStyle: "dark",
              }}
            >
              {/* Protected routes fall back to the first available screen, so keep login first for guests. */}
              <Stack.Protected guard={!isAuthenticated}>
                <Stack.Screen
                  name="auth/login"
                  options={{ headerShown: false }}
                  initialParams={initialSharedPostId ? { sharedPostId: initialSharedPostId } : undefined}
                />
                <Stack.Screen name="auth/register" options={{ headerShown: false }} />
                <Stack.Screen name="auth/password-reset" options={{ headerShown: false }} />
              </Stack.Protected>
              <Stack.Protected guard={isAuthenticated}>
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              </Stack.Protected>
              <Stack.Protected guard={isAdmin}>
                <Stack.Screen name="admin" options={{ title: "관리자", headerShown: !isWeb }} />
              </Stack.Protected>
              <Stack.Screen name="share/post/[postId]" options={{ headerShown: false }} />
              <Stack.Screen name="legal/terms" options={{ headerShown: false }} />
              <Stack.Screen name="legal/privacy" options={{ headerShown: false }} />
              <Stack.Screen name="legal/account-deletion" options={{ headerShown: false }} />
              <Stack.Screen name="legal/support" options={{ headerShown: false }} />
            </Stack>
          </PostLinkContinuationContext.Provider>
          <AppNetworkError />
          <StatusBarScrim />
        </KeyboardViewport>
      </View>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EEF2FE", // app.json splash.backgroundColor와 같은 값
  },
  splashLogo: {
    width: "100%",
    height: "100%",
  },
  viewport: {
    flex: 1,
    backgroundColor: "#F7F8FA",
  },
  webViewport: {
    alignItems: "center",
    backgroundColor: "#ECEFF5",
  },
  appShell: {
    flex: 1,
    width: "100%",
    backgroundColor: "#FFFFFF",
  },
  webAppShell: {
    maxWidth: 405,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: "#E1E4E9",
  },
});
