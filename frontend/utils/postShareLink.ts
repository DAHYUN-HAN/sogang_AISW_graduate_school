import type { Board, PostDetail } from "../types";

export const PUBLIC_POST_ORIGIN = "https://www.aisw-campus.com";
export const POST_SHARE_PATH_PREFIX = "/share/post/";

export function postShareLink(
  post: Pick<PostDetail, "id" | "board_id" | "status">,
  board?: Pick<Board, "id" | "read_permission" | "is_active">,
): string | null {
  if (!Number.isSafeInteger(post.id) || post.id <= 0 || post.status !== "published") return null;
  if (!board || board.id !== post.board_id || board.is_active === false) return null;
  if (board.read_permission !== "guest" && board.read_permission !== "user") return null;

  return `${PUBLIC_POST_ORIGIN}${POST_SHARE_PATH_PREFIX}${post.id}`;
}
