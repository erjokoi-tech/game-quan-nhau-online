// Load test theo giai đoạn bằng k6: 100 / 500 / 1.000 / 5.000 / 10.000 phiên.
// Chạy:  STAGE=100 BASE_URL=https://game.example.com k6 run deploy/load-test.js
// Tài khoản test phải được tạo sẵn (seed) trước khi chạy giai đoạn lớn;
// không dùng tài khoản người chơi thật cho load test.
import http from "k6/http";
import { check, sleep } from "k6";

const STAGE = Number(__ENV.STAGE || 100);
const BASE = __ENV.BASE_URL || "http://localhost:8080";

export const options = {
  scenarios: {
    // đăng nhập dồn dập đầu phiên
    login_burst: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "1m", target: STAGE },
        { duration: "3m", target: STAGE },
        { duration: "30s", target: 0 },
      ],
      exec: "playerSession",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    // p95 mục tiêu theo giai đoạn; nới dần ở giai đoạn lớn (xem HOSTING.md)
    http_req_duration: [`p(95)<${STAGE <= 100 ? 300 : STAGE <= 1000 ? 500 : 800}`],
  },
};

function action(name, args) {
  return http.post(`${BASE}/actions`, JSON.stringify({ action: name, args }), {
    headers: { "Content-Type": "application/json" },
  });
}

export function playerSession() {
  const id = __VU;
  const login = action("login", {
    username: `loadtest_${id}`,
    password: __ENV.LOADTEST_PASSWORD || "loadtest-password",
  });
  check(login, { "login ok or queued": (r) => r.status === 200 });
  let token = null;
  try {
    token = JSON.parse(login.body).token;
  } catch (_) {
    /* hàng chờ / lỗi: kết thúc phiên ảo */
  }
  if (!token) {
    sleep(5);
    return;
  }
  // heartbeat mỗi ~60s + autosave gom theo đợt như client thật
  for (let i = 0; i < 3; i++) {
    const beat = action("heartbeat", { token });
    check(beat, { "heartbeat ok": (r) => r.status === 200 });
    sleep(20);
  }
  const save = action("getSave", { token });
  check(save, { "getSave ok": (r) => r.status === 200 });
  sleep(5);
}
