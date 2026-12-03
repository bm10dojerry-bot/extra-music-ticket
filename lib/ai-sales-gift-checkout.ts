import "server-only";
import {AiCheckoutError, buildAiQuote, type AiCheckoutContext, type AiSalesQuote} from "./ai-sales-checkout";
import {
  MINH_VUONG_GIFT_MAX_SEATS,
  MINH_VUONG_GIFT_OFFER,
  MINH_VUONG_GIFT_SHOW_ID,
  isMinhVuongGiftSeat,
} from "./minh-vuong-gift-policy";

export async function buildMinhVuongGiftQuote(
  context: AiCheckoutContext,
  input: {seats: string[]; name: string; phone: string; email: string},
): Promise<AiSalesQuote> {
  if (!input.seats.length || input.seats.length > MINH_VUONG_GIFT_MAX_SEATS ||
      !input.seats.every(isMinhVuongGiftSeat) || new Set(input.seats).size !== input.seats.length) {
    throw new AiCheckoutError("INVALID_INPUT", "Mỗi đơn được chọn từ 1 đến 5 ghế G16–G65 hoặc H16–H65.");
  }
  const request = {
    showId: MINH_VUONG_GIFT_SHOW_ID,
    offer: MINH_VUONG_GIFT_OFFER,
    seats: input.seats,
    name: input.name,
    phone: input.phone,
    email: input.email,
  };
  return buildAiQuote(context, request);
}
