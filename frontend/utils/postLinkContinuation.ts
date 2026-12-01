import { createContext, type MutableRefObject } from "react";

import { POST_SHARE_PATH_PREFIX, PUBLIC_POST_ORIGIN } from "./postShareLink";

export type LoginContinuation = { postId: string | null; sessionGeneration: number };
type LoginContinuationRef = MutableRefObject<LoginContinuation | null>;

const POST_DETAIL_PATH_PREFIX = "/board/post/";
const NATIVE_SCHEME_ORIGIN = "sogang-community:/";
const NATIVE_DETAIL_LINK_PREFIX = `${NATIVE_SCHEME_ORIGIN}${POST_DETAIL_PATH_PREFIX}`;
const NATIVE_SHARE_LINK_PREFIXES = [
  `${PUBLIC_POST_ORIGIN}${POST_SHARE_PATH_PREFIX}`,
  `${NATIVE_SCHEME_ORIGIN}${POST_SHARE_PATH_PREFIX}`,
  NATIVE_DETAIL_LINK_PREFIX,
];

export const PostLinkContinuationContext = createContext<LoginContinuationRef | null>(null);

export function readSharedPostId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 && String(id) === value ? value : null;
}

function postIdFromPath(path: string): string | null {
  return path.startsWith(POST_DETAIL_PATH_PREFIX) ? readSharedPostId(path.slice(POST_DETAIL_PATH_PREFIX.length)) : null;
}

export function postIdFromNativeLink(url: string): string | null {
  const prefix = NATIVE_SHARE_LINK_PREFIXES.find((candidate) => url.startsWith(candidate));
  return prefix ? readSharedPostId(url.slice(prefix.length)) : null;
}

export function isNativeSharePath(url: string): boolean {
  const path = url.split(/[?#]/, 1)[0];
  try {
    return /(?:^|\/)share\/+post(?:\/|$)/i.test(decodeURIComponent(path));
  } catch {
    return /(?:^|\/)share\/+post(?:\/|$)/i.test(path);
  }
}

export function postIdFromWebEntry(pathname: string, search: string): string | null {
  if (pathname !== "/auth/login") return postIdFromPath(pathname);
  const ids = new URLSearchParams(search).getAll("sharedPostId");
  return ids.length === 1 ? readSharedPostId(ids[0]) : null;
}

export function takeLoginContinuation(pending: LoginContinuationRef, sessionGeneration: number, tabsReady: boolean): LoginContinuation | null {
  const intent = pending.current;
  if (!intent) return null;
  if (intent.sessionGeneration !== sessionGeneration) {
    pending.current = null;
    return null;
  }
  if (!tabsReady) return null;
  pending.current = null;
  return intent;
}
