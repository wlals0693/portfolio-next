import { createHmac } from "node:crypto";
import { connectDB } from "./db";
import { RateBucketModel } from "./models";
import { HttpError } from "./api";
import { isIP } from "node:net";

// Vercel이 덮어쓰는 전용 헤더만 사용합니다. 임의 X-Forwarded-For는 신뢰하지 않습니다.
export function clientAddress(request: Request) {
  if (process.env.VERCEL) {
    const ip = request.headers
      .get("x-vercel-forwarded-for")
      ?.split(",")[0]
      .trim();
    return ip && isIP(ip) ? ip : "unknown";
  }
  return "local";
}
export const limits = {
  login: { max: 5, windowMs: 60000 },
  loginIp: { max: 60, windowMs: 60000 },
  register: { max: 10, windowMs: 3600000 },
  message: { max: 3, windowMs: 60000 },
  comment: { max: 5, windowMs: 60000 },
} as const;
export async function enforceLimit(
  scope: string,
  identifier: string,
  max: number,
  windowMs: number,
  now = Date.now(),
) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is required");
  const start = Math.floor(now / windowMs) * windowMs;
  const digest = createHmac("sha256", secret)
    .update(`${scope}:${identifier}`)
    .digest("hex");
  const id = `${scope}:${start}:${digest}`;
  await connectDB();
  await RateBucketModel.init();
  // _id의 고유 인덱스와 원자적 $inc로 여러 서버의 동시 요청도 같은 카운터를 사용합니다.
  const operation = () =>
    RateBucketModel.findOneAndUpdate(
      { _id: id },
      {
        $inc: { count: 1 },
        $setOnInsert: { expiresAt: new Date(start + windowMs + 3600000) },
      },
      { upsert: true, returnDocument: "after" },
    ).lean();
  let bucket;
  try {
    bucket = await operation();
  } catch (e) {
    if (!(e && typeof e === "object" && "code" in e && e.code === 11000))
      throw e;
    bucket = await operation();
  }
  if (!bucket || bucket.count > max) {
    const seconds = Math.max(1, Math.ceil((start + windowMs - now) / 1000));
    throw new HttpError(
      429,
      `요청이 너무 많습니다. ${seconds}초 후 다시 시도해주세요.`,
      seconds,
    );
  }
}
export async function limitRequest(
  request: Request,
  scope: "register" | "message",
) {
  const p = limits[scope];
  await enforceLimit(scope, clientAddress(request), p.max, p.windowMs);
}
