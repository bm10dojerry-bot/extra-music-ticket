"use client";

import {useEffect, useState, type ReactNode} from "react";
import {transferTimeLeft, watchTransferClock} from "../public/transfer-clock.mjs";

export default function TransferCountdown({expiresAt, children}: {expiresAt: string; children: ReactNode}) {
  const [timeLeft, setTimeLeft] = useState(() => transferTimeLeft(expiresAt));
  useEffect(() => watchTransferClock(expiresAt, setTimeLeft), [expiresAt]);

  if (timeLeft === null) {
    return <p role="status">Đã hết thời gian chuyển khoản. Nếu đã chuyển tiền, vui lòng chờ xác nhận.</p>;
  }
  return <>
    <p>Thời gian chuyển khoản còn lại <strong role="timer" aria-live="off" style={{fontSize:"1.5em", fontVariantNumeric:"tabular-nums"}}>{timeLeft}</strong></p>
    {children}
  </>;
}
