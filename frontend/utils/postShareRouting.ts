import { readSharedPostId } from "./postLinkContinuation";
import { POST_SHARE_PATH_PREFIX } from "./postShareLink";

const campusScheme = "sogang-community";
const androidPackage = "kr.ac.sogang.aisw.campus";
const playStore = `https://play.google.com/store/apps/details?id=${androidPackage}`;
const appStore = "https://apps.apple.com/kr/app/id6809467636";

type BrowserPlatform = {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
};

export function postIdFromSharePath(path: string): string | null {
  if (!path.startsWith(POST_SHARE_PATH_PREFIX)) return null;
  return readSharedPostId(path.slice(POST_SHARE_PATH_PREFIX.length));
}

export function getMobilePostShareTarget(postId: string, browser: BrowserPlatform) {
  const { userAgent, platform, maxTouchPoints = 0 } = browser;
  const isAndroid = /Android/i.test(userAgent);
  const isAppleMobile = /iPhone|iPod|iPad/i.test(userAgent)
    || (platform === "MacIntel" && maxTouchPoints > 1);
  if (!isAndroid && !isAppleMobile) return null;

  const path = `board/post/${postId}`;
  const storeHref = isAndroid ? playStore : appStore;
  const isKakao = /KAKAOTALK/i.test(userAgent);
  const isChrome = /\bChrome\//i.test(userAgent) && !isKakao && !/\bwv\b/i.test(userAgent);
  const schemeHref = `${campusScheme}://${path}`;
  const appHref = isAndroid && isChrome
    ? `intent://${path}#Intent;scheme=${campusScheme};package=${androidPackage};S.browser_fallback_url=${encodeURIComponent(storeHref)};end`
    : schemeHref;
  return { appHref, storeHref, autoOpenHref: isAndroid && isKakao ? schemeHref : null };
}
