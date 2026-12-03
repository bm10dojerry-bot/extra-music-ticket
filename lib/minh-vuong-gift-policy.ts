export const MINH_VUONG_GIFT_OFFER = "minh-vuong-gift" as const;
export const MINH_VUONG_GIFT_SHOW_ID = "minh-vuong-0512";
export const MINH_VUONG_GIFT_PRICE = 99_000;
export const MINH_VUONG_GIFT_MAX_SEATS = 5;

export function isMinhVuongGiftSeat(seat: string): boolean {
  return /^[GH](?:1[6-9]|[2-5][0-9]|6[0-5])$/.test(seat);
}
