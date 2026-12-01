import { useUserStore } from "../stores/userStore";
import { isNativeSharePath, postIdFromNativeLink } from "../utils/postLinkContinuation";

export async function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  const postId = postIdFromNativeLink(path);
  if (!postId) return isNativeSharePath(path) ? "/share/post/invalid" : path;

  // Expo resolves the launch URL before the root layout mounts.
  await useUserStore.getState().hydrateSession();
  return useUserStore.getState().isAuthenticated ? `/board/post/${postId}` : `/auth/login?sharedPostId=${postId}`;
}
