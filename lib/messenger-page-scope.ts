import "server-only";
import {createHmac} from "node:crypto";
import {AsyncLocalStorage} from "node:async_hooks";

export const bellPageId = "872878119252348";
const pageScope = new AsyncLocalStorage<string>();

export function currentMessengerPage() {
  return pageScope.getStore() ?? process.env.META_MESSENGER_PAGE_ID ?? "";
}

export function withMessengerPage<T>(pageId: string, task: () => T) {
  if (!pageId || (pageId !== process.env.META_MESSENGER_PAGE_ID && pageId !== bellPageId)) {
    throw new Error("Unconfigured Messenger Page");
  }
  return pageScope.run(pageId, task);
}

export function bellPageToken() {
  const token = process.env.META_THE_BELL_PAGE_ACCESS_TOKEN?.trim();
  return token && token.length >= 20 && !/\s/.test(token) ? token : "";
}

type IdentityCheck = { token: string; version: string; validUntil: number; matches: boolean };
let lastCheck: IdentityCheck | undefined;

export async function bellPageIdentityMatches(version: string) {
  const token = bellPageToken();
  if (!token || !/^v[0-9]{1,3}\.[0-9]{1,2}$/.test(version)) return false;
  if (lastCheck && lastCheck.token === token && lastCheck.version === version && lastCheck.validUntil > Date.now()) {
    return lastCheck.matches;
  }
  const url = new URL("https://graph.facebook.com/" + version + "/me");
  url.searchParams.set("fields", "id");
  const secret = process.env.META_MESSENGER_APP_SECRET;
  if (secret) url.searchParams.set("appsecret_proof", createHmac("sha256", secret).update(token).digest("hex"));
  let matches = false;
  try {
    const response = await fetch(url, {
      headers: {Authorization: "Bearer " + token},
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000)
    });
    const data = await response.json();
    matches = response.ok && data?.id === bellPageId;
    const status = !response.ok ? "rejected" : matches ? "verified" : "different_identity";
    console.info("[bell-messenger] Page credential", status, response.status,
      Number(data?.error?.code) || 0, Number(data?.error?.error_subcode) || 0);
  } catch {
    console.warn("[bell-messenger] Page identity check unavailable");
  }
  lastCheck = {token, version, matches, validUntil: Date.now() + (matches ? 300000 : 15000)};
  return matches;
}
