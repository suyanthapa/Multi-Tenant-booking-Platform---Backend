// scripts/race-test.mjs
//
// Fires one booking request per user at the SAME instant for a category
// that has exactly ONE free room, then checks that exactly one wins.
//
// Setup:
//   1. A category with exactly one ACTIVE resource
//   2. Three CUSTOMER accounts (edit USERS below)
//
// Run (Node 18.14+):
//   BUSINESS_ID=<uuid> CATEGORY_ID=<uuid> node scripts/race-test.mjs

const BASE = process.env.API_URL ?? "http://localhost:8000/api";

const USERS = [
    { email: "suyanthapa07@gmail.com", password: "Suyan@#" },
  { email: "demouser2@gmail.com", password: "Suyan@#" },
  { email: "demouser1@gmail.com", password: "Suyan@#" },
  
];


// Random future dates so re-running never collides with the previous run
function isoDate(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}
const start = 30 + Math.floor(Math.random() * 300);

// Match this to your createBookingSchema
const BOOKING = {
  businessId: process.env.BUSINESS_ID,
  categoryId: process.env.CATEGORY_ID,
  checkIn: isoDate(start),
  checkOut: isoDate(start + 2),
};

async function login({ email, password }) {
  const res = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Login failed for ${email}: ${res.status} ${text}`);
  }

  // tokens arrive as httpOnly cookies, so forward them on the booking call
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { email, cookie };
}

async function book({ email, cookie }) {
  const t0 = performance.now();
  const res = await fetch(`${BASE}/bookings`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(BOOKING),
  });
  const body = await res.json().catch(() => ({}));

  return {
    user: email,
    status: res.status,
    result: body.data?.id ?? body.message ?? "",
    ms: Math.round(performance.now() - t0),
  };
}

async function main() {
  if (!BOOKING.businessId || !BOOKING.categoryId) {
    console.log("Set BUSINESS_ID and CATEGORY_ID first (use quotes in PowerShell).");
    process.exitCode = 1;
    return;
  }

  console.log(`Dates: ${BOOKING.checkIn} -> ${BOOKING.checkOut}`);

  // log everyone in first so login time doesn't spread the requests apart
  const sessions = [];
  for (const user of USERS) sessions.push(await login(user));

  // start gate: every request waits here, then all leave together
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const attempts = sessions.map(async (s) => {
    await gate;
    return book(s);
  });

  release();
  const results = await Promise.all(attempts);

  console.table(results);

  const created = results.filter((r) => r.status === 201).length;
  const conflicts = results.filter((r) => r.status === 409).length;
  console.log(`\ncreated: ${created} | conflicts: ${conflicts}`);

  if (created === 1 && conflicts === results.length - 1) {
    console.log("PASS - exactly one booking succeeded");
  } else {
    console.log("FAIL - double booking or unexpected status codes");
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});