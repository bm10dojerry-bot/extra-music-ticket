import { AiCheckoutError, getAiSeatSnapshot } from "./ai-sales-checkout";
import { MINH_VUONG_GIFT_SHOW_ID, isMinhVuongGiftSeat } from "./minh-vuong-gift-policy";

export async function getGiftFreeSeats(): Promise<string[]> {
  try {
    const { show, seats, taken } = await getAiSeatSnapshot(MINH_VUONG_GIFT_SHOW_ID);
    if (show.date !== "2026-12-05" || show.venueId !== "ccc" || !show.prices.D) {
      throw new Error("Chưa xác minh được điều kiện mở bán vé Giai Điệu.");
    }
    return seats
      .filter(seat => seat.zone === "D" && isMinhVuongGiftSeat(seat.id) && !taken.has(seat.id))
      .map(seat => seat.id);
  } catch (error) {
    if (error instanceof AiCheckoutError && error.code === "SHOW_CLOSED") return [];
    throw error;
  }
}
