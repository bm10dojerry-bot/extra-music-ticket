import "server-only";
import {getMessengerGraphConfig} from "./facebook-messenger";
import {norm} from "./ai-sales-timeout-policy";

type Evidence = {id:string|null; ambiguous:boolean};
type Attachment = {url?:string; unshimmed_url?:string; subattachments?:Attachments};
type Attachments = {data?:Attachment[]; paging?:{next?:string}};
type PagePost = {id?:string; from?:{id?:string}; message?:string; attachments?:Attachments; error?:unknown};
const noEvidence = ():Evidence => ({id:null, ambiguous:false});
const conflict = ():Evidence => ({id:null, ambiguous:true});
const digits = /^\d{5,80}$/;

function linkedShow(value:string):string|null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !["iextra.net","www.iextra.net"].includes(url.hostname)) return null;
    return url.pathname.match(/^\/show\/([a-z0-9-]{3,100})\/?$/)?.[1] ?? null;
  } catch { return null; }
}

function postEvidence(post:PagePost, shows:readonly {id:string}[], match:(text:string)=>Evidence):Evidence {
  const message = post.message ?? "";
  if (typeof message !== "string" || message.length > 12000) return conflict();
  const urls:string[] = message.match(/https?:\/\/[^\s<>()"'\u200B]+/gi) ?? [];
  const content = message.replace(/https?:\/\/[^\s<>()"'\u200B]+/gi, " ");
  // Schedule creatives can include artists outside the currently open catalog.
  if (/\b(?:line up|lineup|lich (?:dien|bieu dien) (?:thang|tuan)|chuoi dem nhac|nhieu (?:dem nhac|suat dien))\b/.test(norm(content))) return conflict();
  const ids = new Set<string>();
  const textEvidence = match(content);
  if (textEvidence.ambiguous) return conflict();
  if (textEvidence.id) ids.add(textEvidence.id);
  const groups = post.attachments ? [post.attachments] : [];
  for (const group of groups) {
    if (group.paging?.next || !Array.isArray(group.data) || group.data.length > 8) return conflict();
    for (const item of group.data) {
      if (typeof item.unshimmed_url === "string") urls.push(item.unshimmed_url);
      if (typeof item.url === "string") urls.push(item.url);
      if (item.subattachments) groups.push(item.subattachments);
    }
  }
  for (const url of urls) {
    const id = linkedShow(url.replace(/[.,!?;:]+$/, ""));
    if (id) ids.add(id);
  }
  if (ids.size === 0) return noEvidence();
  if (ids.size !== 1) return conflict();
  const [id] = ids;
  return shows.some(show => show.id === id) ? {id,ambiguous:false} : conflict();
}

/** Read only the original post authored by the Page owning this verified Messenger event. */
export async function readAdPostEvidence(pageId:string, postId:string, shows:readonly {id:string}[],
  match:(text:string)=>Evidence):Promise<Evidence> {
  if (!digits.test(pageId) || !digits.test(postId) || !shows.length) return noEvidence();
  const signal = AbortSignal.timeout(2400);
  const timeout = new Promise<null>(resolve => signal.addEventListener("abort", () => resolve(null), {once:true}));
  try {
    const config = await Promise.race([getMessengerGraphConfig(), timeout]);
    if (!config || config.pageId !== pageId || !config.pageToken || !/^v\d{1,3}\.\d{1,2}$/.test(config.apiVersion)) return noEvidence();
    const composite = pageId + "_" + postId;
    const url = new URL("https://graph.facebook.com/" + config.apiVersion + "/" + composite);
    url.searchParams.set("fields","id,from{id},message,attachments.limit(8){unshimmed_url,url,subattachments.limit(8){unshimmed_url,url}}");
    const response = await fetch(url, {method:"GET",headers:{Authorization:"Bearer " + config.pageToken},
      redirect:"error",cache:"no-store",signal});
    if (!response.ok) return noEvidence();
    const post = await response.json() as PagePost;
    if (post?.error || post?.id !== composite || post.from?.id !== pageId) return noEvidence();
    return postEvidence(post, shows, match);
  } catch { return noEvidence(); }
}
