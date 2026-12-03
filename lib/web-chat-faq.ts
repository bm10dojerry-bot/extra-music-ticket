import "server-only";
import {staffDb} from "./staff-auth";
import {getAiSalesSettings} from "./ai-sales";
import {listAiSalesShows, type AiSalesShow} from "./ai-sales-checkout";
import {knownShowFaq} from "./ad-chat-faq";
import {adsForPage, bellAdsPageId, isMultiShowAd} from "./messenger-extra-ad-shows";
import {matchShowEvidence} from "./messenger-show-signals";
import {customerRequestsHuman} from "./messenger-sale-memory";
import {explicitStop, isPing, norm, sensitiveQuestion} from "./ai-sales-timeout-policy";

const slug = /^[a-z0-9-]{3,100}$/;
const pagesWithVerifiedCreatives = ["1223940670813189", bellAdsPageId];
type Turn = {id:number; sender:string; body:string; staff_name?:string|null};
type Due = {chat_id:string; show_id:string|null; web_source_context:string|null; customer_message_id:number};

export function webHumanRequest(body:string) {
  return explicitStop(body) || customerRequestsHuman(body);
}

// Only retain a catalog slug. Click IDs, campaign text, referrer URLs and visitor identifiers are never stored.
export function webLandingSource(referer:string|null, origin:string|null):string|null {
  if (!referer || !origin) return null;
  let url:URL;
  try { url = new URL(referer); } catch { return null; }
  if (url.origin !== origin) return null;
  const ids = new Set<string>();
  const pathShow = url.pathname.match(/^\/show\/([a-z0-9-]{3,100})\/?$/)?.[1];
  if (pathShow) ids.add(pathShow);
  for (const key of ["show", "showId", "show_id"]) {
    for (const value of url.searchParams.getAll(key)) {
      if (!slug.test(value)) return "unresolved";
      ids.add(value);
    }
  }
  let unknownAd = false;
  for (const key of ["ad_id", "post_id"]) {
    for (const id of url.searchParams.getAll(key)) {
      if (!/^\d{5,80}$/.test(id)) continue;
      if (pagesWithVerifiedCreatives.some(page => isMultiShowAd(page,id))) {
        if (pathShow) continue; // The visitor has selected a specific show landing page.
        return "unresolved";
      }
      const matches = pagesWithVerifiedCreatives.flatMap(page => adsForPage(page)?.[id] ?? []);
      if (!matches.length) unknownAd = true;
      for (const match of matches) ids.add(match);
    }
  }
  if (ids.size === 1) return "show:" + [...ids][0];
  return ids.size > 1 || unknownAd ? "unresolved" : null;
}

function selectedShow(shows:AiSalesShow[], body:string, source:string|null, showId:string|null) {
  const named = matchShowEvidence(body, shows);
  if (named.ambiguous) return undefined;
  const sourceId = source?.startsWith("show:") ? source.slice(5) : null;
  const id = named.id ?? (source === null ? showId : sourceId);
  return shows.find(show => show.id === id);
}

function answerFor(show:AiSalesShow, body:string, history:Turn[]) {
  const answer = knownShowFaq(show, body, history, "website");
  if (answer || sensitiveQuestion(body) || webHumanRequest(body)) return answer;
  // An explicitly named artist can be part of a price question on the general website chat.
  const artists = show.artist.split(/\s*(?:[+&,;]|\bvà\b)\s*/iu).map(norm).filter(name => name.length >= 4);
  let question = " " + norm(body) + " ";
  for (const name of artists) question = question.replace(" " + name + " ", " ");
  if (question.trim() === norm(body)) return null;
  question = question.trim().replace(/(?: xem)? (?:show|dem nhac)(?: cua(?: ca si| nghe si)?)?$/, "");
  return knownShowFaq(show, question, history, "website");
}

async function enabled() {
  return process.env.VERCEL_ENV === "production" && Boolean((await getAiSalesSettings())?.enabled);
}

export async function shouldHoldWebFaq(body:string, source:string|null, showId:string|null) {
  if (webHumanRequest(body) || sensitiveQuestion(body) || !await enabled()) return false;
  const show = selectedShow(await listAiSalesShows(), body, source, showId);
  return Boolean(show && answerFor(show, body, []));
}

async function processWebFaq(row:Due, shows:AiSalesShow[]) {
  const rows = await staffDb("extra_support_messages?chat_id=eq." + encodeURIComponent(row.chat_id) +
    "&select=id,sender,body,staff_name&order=id.desc&limit=32") as Turn[];
  const history = rows.slice().reverse();
  if (history.at(-1)?.id !== row.customer_message_id || history.at(-1)?.sender !== "customer") return false;
  if (history.some(turn => turn.sender === "staff" && turn.staff_name !== "EXTRA AI")) return false;
  const lastStaff = history.findLastIndex(turn => turn.sender === "staff");
  if (lastStaff < 0 && rows.length === 32) return false;
  const pending = history.slice(lastStaff + 1);
  let selected:AiSalesShow|undefined;
  const answers = new Set<string>();
  for (const turn of pending) {
    if (turn.sender !== "customer" || webHumanRequest(turn.body) || sensitiveQuestion(turn.body)) return false;
    if (turn.id !== row.customer_message_id && (isPing(turn.body) || /^(?:xin chao|chao (?:em|shop|ad))(?: a)?$/.test(norm(turn.body)))) continue;
    const show = selectedShow(shows, turn.body, row.web_source_context, row.show_id);
    if (!show || (selected && show.id !== selected.id)) return false;
    const answer = answerFor(show, turn.body, history);
    if (!answer) return false;
    selected = show;
    answers.add(answer);
  }
  const body = [...answers].join("\n\n");
  if (!selected || !body || body.length > 1200) return false;
  // The database locks the chat and checks the clock, latest message, human takeover and this catalog snapshot.
  return (await staffDb("rpc/extra_web_faq_reply", {method:"POST", body:JSON.stringify({
    p_chat_id:row.chat_id, p_message_id:row.customer_message_id, p_show_id:selected.id,
    p_date:selected.date, p_time:selected.time, p_venue:selected.venueId, p_prices:selected.prices, p_body:body
  })})) === true;
}

export async function runWebChatFaq() {
  const metrics = {eligible:0, sent:0, errors:0};
  if (!await enabled()) return metrics;
  const due = await staffDb("rpc/extra_web_faq_due", {method:"POST", body:JSON.stringify({p_limit:24})}) as Due[];
  metrics.eligible = due.length;
  if (!due.length) return metrics;
  const shows = await listAiSalesShows();
  for (let i = 0; i < due.length; i += 4) {
    const batch = await Promise.allSettled(due.slice(i,i+4).map(row => processWebFaq(row, shows)));
    for (const result of batch) {
      if (result.status === "rejected") metrics.errors++;
      else if (result.value) metrics.sent++;
    }
  }
  return metrics;
}
