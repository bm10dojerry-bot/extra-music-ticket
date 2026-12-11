/**
 * Retire the unconditional 30-second generic nudge. A reply can already
 * contain a question; sending another interrupts the customer's decision.
 * The 3-minute worker owns contextual, guarded follow-up instead.
 * Keep these exports for the existing worker, cron and old ledger callers.
 */
export const IDLE_QUESTION="Anh/chị có cần tư vấn gì thêm không ạ?";
export function shouldOfferHelp(_customer:string):boolean{return false;}
export async function followUpAfterAnswer(_job:string,_chat:string,_source:number):Promise<void>{}
export async function recoverIdleReminders():Promise<void>{}
