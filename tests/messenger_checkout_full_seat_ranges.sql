-- Pure predicate regression tests. Synthetic contacts only; no writes or sends.
WITH fixtures AS (
 SELECT value->>'name' AS name, value->'messages' AS messages, value->'quote' AS quote,
        (value->>'expected')::boolean AS expected
 FROM jsonb_array_elements($fixtures$[
  {
    "name": "en_dash",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "hyphen",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01-C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "em_dash",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01—C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "spaces",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01 – C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "enumerated",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01, C02, C03, C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "two_ranges",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C02, C03–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "disjoint_ranges",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C02, C05–C06 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C05",
        "C06"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "no_endpoint_only_consent",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "reverse_range",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C04–C01 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "cross_row_range",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–D04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "D04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "zero_seat",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C00–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C00",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "above_max",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C79–C81 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C79",
        "C81"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "too_long",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C21 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C21"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "chained_range",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04–C07 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C04",
        "C07"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "short_final_endpoint",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "short_first_endpoint",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) 01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "one_digit_endpoint",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C1–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "multiple_dashes",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01--C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "spaced_multiple_dashes",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01 – – C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "unknown_row",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) P01–P04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "P01",
        "P04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "range_with_extra_seat",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04, C05 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "range_too_short_for_quote",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C03 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "non_range_quantity_only",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) 4 VIP của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "missing_phone",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "missing_email",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "wrong_phone",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234568\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "wrong_email",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail another@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "wrong_artist",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Minh Vương ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "human_staff_not_ai",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "Nhân viên",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "no_booking_request",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Khắc Việt C01–C04 còn trống, giá 449.000đ mỗi ghế."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "latest_customer_just_question",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      },
      {
        "sender": "customer",
        "body": "C01–C04 giá bao nhiêu?"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "customer_declined_then_contacts",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Không mua nữa"
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "customer_changed_seats",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Đổi ghế C05–C08"
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "last_sender_staff",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      },
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Để em kiểm tra."
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "explicit_customer_enumeration",
    "messages": [
      {
        "sender": "customer",
        "body": "Chốt đêm Khắc Việt ghế C01, C02, C03, C04"
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "explicit_customer_range",
    "messages": [
      {
        "sender": "customer",
        "body": "Chốt đêm Khắc Việt ghế C01–C04"
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "contacts_split_turns",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu"
      },
      {
        "sender": "customer",
        "body": "0901234567"
      },
      {
        "sender": "customer",
        "body": "fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "international_phone",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n+84901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "invalid_staff_range_clears_prior_anchor",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C04–C01 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "invalid_customer_range_clears_prior_anchor",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "C04–C01"
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "corrected_prompt_reanchors",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C04–C01 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "corrected_customer_choice_reanchors",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "C04–C01"
      },
      {
        "sender": "customer",
        "body": "Chốt đêm Khắc Việt ghế C01–C04"
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "invalid_range_then_contacts_without_correction",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "C04–C01"
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      },
      {
        "sender": "customer",
        "body": "Oke"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "date_and_phone_dashes_do_not_block",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 2026-12-26 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n090-123-4567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "max_twenty_seat_range",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C20 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04",
        "C05",
        "C06",
        "C07",
        "C08",
        "C09",
        "C10",
        "C11",
        "C12",
        "C13",
        "C14",
        "C15",
        "C16",
        "C17",
        "C18",
        "C19",
        "C20"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "inclusive_last_seat",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C79–C80 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C79",
        "C80"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "last_allowed_row",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) O01–O04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "O01",
        "O02",
        "O03",
        "O04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  },
  {
    "name": "malformed_tail_C01-C04-C05x",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01-C04-C05x của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "malformed_tail_clears_anchor_C01-C04-C05x",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "C01-C04-C05x"
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "malformed_tail_C01-C04-C",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01-C04-C của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "malformed_tail_clears_anchor_C01-C04-C",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "C01-C04-C"
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "malformed_tail_C01-C04C",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01-C04C của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "malformed_tail_clears_anchor_C01-C04C",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "C01-C04C"
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "malformed_tail_C01-C04-C05_",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01-C04-C05_ của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "malformed_tail_clears_anchor_C01-C04-C05_",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "C01-C04-C05_"
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "malformed_tail_C01-C04-C05ạ",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01-C04-C05ạ của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "malformed_tail_clears_anchor_C01-C04-C05ạ",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "C01-C04-C05ạ"
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail fixture@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "fixture@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "email_range_is_not_seat_choice",
    "messages": [
      {
        "sender": "customer",
        "body": "Đặt đêm Khắc Việt\nNguyễn Văn Mẫu\n0901234567\nEmail c01-c04@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "c01-c04@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "email_single_is_not_seat_choice",
    "messages": [
      {
        "sender": "customer",
        "body": "Đặt đêm Khắc Việt\nNguyễn Văn Mẫu\n0901234567\nEmail c01@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "c01@example.com",
      "seats": [
        "C01"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": false
  },
  {
    "name": "real_seat_prompt_with_range_email",
    "messages": [
      {
        "sender": "staff",
        "staff_name": "EXTRA AI",
        "body": "Dạ, ghế hạng B (VIP) C01–C04 của đêm Khắc Việt ngày 26/12 còn trống và liền nhau. Tổng 4 vé là 1.796.000đ. Mình gửi em họ tên, số điện thoại và email nhận vé để em lập đơn và gửi mã QR thanh toán nhé."
      },
      {
        "sender": "customer",
        "body": "Nguyễn Văn Mẫu\n0901234567\nEmail c01-c04@example.com"
      }
    ],
    "quote": {
      "artist": "Khắc Việt",
      "name": "Nguyễn Văn Mẫu",
      "phone": "0901234567",
      "email": "c01-c04@example.com",
      "seats": [
        "C01",
        "C02",
        "C03",
        "C04"
      ],
      "giftSeats": [],
      "showId": "khac-viet-2612",
      "date": "2026-12-26",
      "amount": 1796000
    },
    "expected": true
  }
]$fixtures$::jsonb)
), results AS (
 SELECT name, expected, public.extra_messenger_ai_details_ready(messages,quote) AS actual FROM fixtures
)
SELECT name, expected, actual, actual IS NOT DISTINCT FROM expected AS passed FROM results ORDER BY name;
