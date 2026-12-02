import "server-only";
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
  const token = process.env.META_THE_BELL_PAGE_ACCESS_TOKEN;
  return token && token.length >= 20 && !/\s/.test(token) ? token : "";
}

export async function bellPageIdentityMatches(version: string) {
  const response = await fetch("https://graph.facebook.com/" + version + "/me?fields=id", {
    headers: {Authorization: "Bearer " + bellPageToken()},
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000)
  });
  return response.ok && (await response.json()).id === bellPageId;
}
