import { NextResponse } from "next/server";
import { requireRole } from "../../../../../lib/staff-auth";
import { sendZaloTicket, zaloConfigured } from "../../../../../lib/zalo-zbs";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!await requireRole(["admin"])) {
    return NextResponse.json({ error: "Không có quyền" }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  const code = typeof body?.orderCode === "string" ? body.orderCode.trim().toUpperCase() : "";
  if (!/^EX[0-9A-F]{16}$/.test(code)) {
    return NextResponse.json({ error: "Mã đơn vé không hợp lệ." }, { status: 400 });
  }
  const templateId = process.env.ZALO_ZBS_TEST_TEMPLATE_ID;
  if (!templateId || !await zaloConfigured(templateId)) {
    return NextResponse.json({ error: "Chưa cấu hình OA và mẫu gửi thử đã được Zalo duyệt." }, { status: 503 });
  }
  try {
    const result = await sendZaloTicket(code, templateId);
    if (result === "accepted") {
      return NextResponse.json({ message: "Zalo đã tiếp nhận vé thử của đơn " + code + "." });
    }
    if (result === "skipped") {
      return NextResponse.json({ error: "Đơn chưa đủ điều kiện gửi. Kiểm tra thanh toán, số điện thoại và nhật ký gửi của đơn." }, { status: 409 });
    }
    return NextResponse.json({ error: "Zalo chưa xác nhận tiếp nhận vé thử. Kiểm tra nhật ký gửi của đơn." }, { status: 502 });
  } catch {
    return NextResponse.json({ error: "Chưa tra cứu hoặc gửi được đơn vé thử." }, { status: 503 });
  }
}
