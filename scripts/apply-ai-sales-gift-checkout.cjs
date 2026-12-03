"use strict";
const fs = require("node:fs");
const assert = require("node:assert/strict");

// The historical build pins the hash of the original checkout file before applying its patches.
const file = "lib/ai-sales-checkout.ts";
let source = fs.readFileSync(file, "utf8");
function replaceOnce(before, after) {
  assert.equal(source.split(before).length, 2, "Gift checkout build anchor: " + before);
  source = source.replace(before, () => after);
}
replaceOnce('import "server-only";', [
  'import "server-only";',
  'import {MINH_VUONG_GIFT_OFFER, MINH_VUONG_GIFT_PRICE} from "./minh-vuong-gift-policy";',
].join("\n"));
replaceOnce('export type AiQuoteInput={showId:string;', 'export type AiQuoteInput={offer?:typeof MINH_VUONG_GIFT_OFFER;showId:string;');
replaceOnce('export type AiSalesQuote={', 'export type AiSalesQuote={\n  offer?:typeof MINH_VUONG_GIFT_OFFER;');
replaceOnce('input.seats,childSeats,giftSeats,promotion,name,phone,email', [
  'input.seats,childSeats,giftSeats,',
  '// The offer code in promotion makes older databases reject the request before persisting a regular-price quote.',
  '      promotion:input.offer===MINH_VUONG_GIFT_OFFER && promotion==="none"?MINH_VUONG_GIFT_OFFER:promotion,',
  '      ...(input.offer?{offer:input.offer}:{}),name,phone,email',
].join("\n"));
replaceOnce('  return quoteFrom(row);', [
  '  const quote=quoteFrom(row);',
  '  if(input.offer && (quote.offer!==input.offer || quote.amount!==input.seats.length*MINH_VUONG_GIFT_PRICE))',
  '    throw new AiCheckoutError("PRICE_UNAVAILABLE","Chưa xác minh được giá vé quà tặng.");',
  '  return quote;',
].join("\n"));
fs.writeFileSync(file, source);
