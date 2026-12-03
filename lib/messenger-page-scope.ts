import "server-only";
import {createHmac} from "node:crypto";
import {AsyncLocalStorage} from "node:async_hooks";

export const bellPageId = "872878119252348";
const pageScope = new AsyncLocalStorage<string>();

export function currentMessengerPage() {
  return pageScope.getStore() ?? process.env.META_MESSENGER_PAGE_ID ?? "";
}

/** Only the verified connection registry can grant a Page access to the worker. */
export async function managedMessengerPageIds(onlyPage?: string): Promise<string[]> {
  if (onlyPage !== undefined && !/^[0-9]{5,40}$/.test(onlyPage)) return [];
  const {staffDb} = await import("./staff-auth");
  const pages = new Set<string>();
  const batchSize = 100;
  const filter = onlyPage ? "&page_id=eq." + onlyPage : "";
  for (let offset = 0; ; offset += batchSize) {
    const path = "rpc/extra_facebook_managed_pages?order=page_id&limit=" + batchSize + "&offset=" + offset + filter;
    let rows:unknown;
    try {
      rows = await staffDb(path, {method:"POST", body:"{}", signal:AbortSignal.timeout(6000)});
    } catch (error) {
      const {missingFacebookRpc,getFacebookPageConnectionStatus,FACEBOOK_PAGE_ID} = await import("./facebook-page-connection");
      if (!missingFacebookRpc(error)) throw error;
      const legacy = new Set<string>();
      if ((!onlyPage || onlyPage===bellPageId) && bellPageToken()) legacy.add(bellPageId);
      if ((!onlyPage || onlyPage===FACEBOOK_PAGE_ID) && process.env.META_MESSENGER_PAGE_ID===FACEBOOK_PAGE_ID) {
        const status = await getFacebookPageConnectionStatus();
        if (!status) throw new Error("Primary Messenger Page registry is unavailable");
        if ((status.mode==="stored" && status.connected && !status.expired) || (status.mode==="env" && process.env.META_MESSENGER_PAGE_ACCESS_TOKEN)) legacy.add(FACEBOOK_PAGE_ID);
      }
      return [...legacy];
    }
    if (!Array.isArray(rows)) throw new Error("Messenger Page registry is unavailable");
    for (const row of rows) {
      if (typeof row?.page_id !== "string" || !/^[0-9]{5,40}$/.test(row.page_id)) continue;
      const hasEnv = row.page_id === bellPageId ? Boolean(bellPageToken())
        : row.page_id === process.env.META_MESSENGER_PAGE_ID && Boolean(process.env.META_MESSENGER_PAGE_ACCESS_TOKEN);
      if (row.credential_mode === "stored" || (row.credential_mode === "env" && hasEnv)) pages.add(row.page_id);
    }
    if (onlyPage || rows.length < batchSize) return [...pages];
  }
}

export async function withMessengerPage<T>(pageId: string, task: () => Promise<T>): Promise<T> {
  if (pageScope.getStore() === pageId) return task();
  if (!/^[0-9]{5,40}$/.test(pageId) || !(await managedMessengerPageIds(pageId)).includes(pageId)) {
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

const messengerAppId = "2447629075989535";

function graphFailureCategory(value: unknown) {
  const message = typeof value === "string" ? value.toLowerCase() : "";
  for (const [pattern, label] of [
    [/appsecret.proof/, "app_proof"], [/pages_read_engagement/, "pages_read_engagement"],
    [/nonexisting field|non-existing field/, "field"], [/unsupported get request/, "unsupported_read"],
    [/permission|requires.*access/, "permission"], [/version/, "version"], [/parameter/, "parameter"],
    [/access token/, "token"]
  ] as const) if (pattern.test(message)) return label;
  return "graph_error";
}

async function inspectBellGrant(version: string, token: string, secret: string) {
  const url = new URL("https://graph.facebook.com/" + version + "/debug_token");
  url.searchParams.set("input_token", token);
  const response = await fetch(url.toString(), {
    headers: {Authorization: "Bearer " + messengerAppId + "|" + secret},
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000)
  });
  const raw = await response.json();
  const grant = raw?.data;
  const samePage = String(grant?.profile_id ?? "") === bellPageId;
  const sameApp = String(grant?.app_id ?? "") === messengerAppId;
  const pageToken = grant?.type === "PAGE";
  const scopes = Array.isArray(grant?.scopes) && grant.scopes.includes("pages_messaging");
  const active = grant?.is_valid === true;
  const grantScope = Array.isArray(grant?.granular_scopes)
    ? grant.granular_scopes.find((g: {scope?:string}|null) => g?.scope === "pages_messaging") : undefined;
  const targeted = grantScope?.target_ids === undefined ||
    (Array.isArray(grantScope.target_ids) && grantScope.target_ids.some((id: unknown) => String(id) === bellPageId));
  const matches = response.ok && active && sameApp && pageToken && samePage && scopes && targeted;
  console.info("[bell-messenger] Grant inspection", {status:response.status, active, sameApp,
    pageToken, samePage, scopes, targeted, code:Number(raw?.error?.code)||0});
  return matches;
}

export async function bellPageIdentityMatches(version: string) {
  const token = bellPageToken();
  if (!token || !/^v[0-9]{1,3}\.[0-9]{1,2}$/.test(version)) return false;
  if (lastCheck && lastCheck.token === token && lastCheck.version === version && lastCheck.validUntil > Date.now()) {
    return lastCheck.matches;
  }
  const url = new URL("https://graph.facebook.com/" + version + "/me");
  url.searchParams.set("fields", "id");
  const requestIdentity = async () => {
    const response = await fetch(url.toString(), {
      headers: {Accept: "application/json", Authorization: "Bearer " + token},
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000)
    });
    return {response, data: await response.json()};
  };
  let matches = false;
  try {
    let {response, data} = await requestIdentity();
    const secret = process.env.META_MESSENGER_APP_SECRET;
    if (!response.ok && secret && /appsecret.proof/i.test(String(data?.error?.message || ""))) {
      url.searchParams.set("appsecret_proof", createHmac("sha256", secret).update(token).digest("hex"));
      ({response, data} = await requestIdentity());
    }
    matches = response.ok && data?.id === bellPageId;
    if (!response.ok && data?.error?.code === 100 && secret) {
      matches = await inspectBellGrant(version, token, secret);
    }
    const status = matches ? "verified" : !response.ok ? "rejected" : "different_identity";
    console.info("[bell-messenger] Page credential", status, response.status,
      Number(data?.error?.code) || 0, Number(data?.error?.error_subcode) || 0,
      response.ok ? "identity" : graphFailureCategory(data?.error?.message));
  } catch {
    console.warn("[bell-messenger] Page identity check unavailable");
  }
  lastCheck = {token, version, matches, validUntil: Date.now() + (matches ? 300000 : 15000)};
  return matches;
}
