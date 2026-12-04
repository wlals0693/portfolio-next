import nextEnv from "@next/env";
import mongoose from "mongoose";
import { setServers } from "node:dns/promises";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { createHmac } from "node:crypto";
nextEnv.loadEnvConfig(process.cwd());
const base = process.env.TEST_BASE_URL || "http://localhost:3001";
const marker = `auth-test-${randomUUID().slice(0, 8)}`;
const password = randomBytes(24).toString("base64url");
const emails = [
  `${marker}-a@example.com`,
  `${marker}-b@example.com`,
  `${marker}-admin@example.com`,
];
let projectId,
  statusBefore,
  statusTouched = false;
class Client {
  cookies = new Map();
  async send(path, body, method = "POST", form = false) {
    const r = await fetch(base + path, {
      method,
      redirect: "manual",
      headers: {
        Origin: new URL(base).origin,
        Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
        ...(body
          ? {
              "Content-Type": form
                ? "application/x-www-form-urlencoded"
                : "application/json",
            }
          : {}),
      },
      ...(body
        ? {
            body: form
              ? new URLSearchParams(body).toString()
              : JSON.stringify(body),
          }
        : {}),
      signal: AbortSignal.timeout(30000),
    });
    for (const cookie of r.headers.getSetCookie()) {
      const raw = cookie.split(";")[0];
      const at = raw.indexOf("=");
      this.cookies.set(raw.slice(0, at), raw.slice(at + 1));
    }
    const data = await r.json().catch(() => ({}));
    return { status: r.status, data, headers: r.headers };
  }
  async login(email) {
    const csrf = await this.send("/api/auth/csrf", undefined, "GET");
    assert.ok(csrf.data.csrfToken);
    await this.send(
      "/api/auth/callback/credentials",
      {
        csrfToken: csrf.data.csrfToken,
        email,
        password,
        callbackUrl: base + "/projects",
      },
      "POST",
      true,
    );
    const s = await this.send("/api/auth/session", undefined, "GET");
    assert.equal(s.data.user?.email, email, "실제 로그인 실패");
    return s.data.user;
  }
}
const anon = new Client(),
  a = new Client(),
  b = new Client(),
  admin = new Client();
try {
  const options = {
    dbName: process.env.MONGODB_DB || "portfolio",
    serverSelectionTimeoutMS: 8000,
  };
  try {
    await mongoose.connect(process.env.MONGODB_URI, options);
  } catch (e) {
    if (e.code !== "ECONNREFUSED" || e.syscall !== "querySrv") throw e;
    setServers(["1.1.1.1", "8.8.8.8"]);
    await mongoose.connect(process.env.MONGODB_URI, options);
  }
  const db = mongoose.connection;
  if (process.env.SECURITY_TESTS === "1") {
    assert.ok(
      /(_test|_ci)$/.test(process.env.MONGODB_DB || ""),
      "별도 테스트 DB가 필요합니다.",
    );
    await db.collection("ratebuckets").deleteMany({});
  }
  for (const email of emails) {
    const r = await anon.send("/api/register", {
      name: marker,
      email,
      password,
      role: "admin",
    });
    assert.equal(r.status, 201, `registration HTTP ${r.status}`);
    const u = await db.collection("users").findOne({ email });
    assert.equal(u.role, "user");
    assert.notEqual(u.passwordHash, password);
  }
  await db
    .collection("users")
    .updateOne({ email: emails[2] }, { $set: { role: "admin" } });
  const au = await a.login(emails[0]);
  await b.login(emails[1]);
  assert.equal((await admin.login(emails[2])).role, "admin");
  console.log("PASS: Auth.js 실제 로그인·해시 저장·회원가입 role 조작 차단");
  assert.equal(
    (await anon.send("/api/projects", { password: "5425" })).status,
    401,
  );
  assert.equal((await a.send("/api/projects", {})).status, 403);
  assert.equal(
    (await anon.send("/api/messages/inbox", { password: "5425" })).status,
    401,
  );
  assert.equal((await a.send("/api/messages/inbox", {})).status, 403);
  assert.equal((await admin.send("/api/messages/inbox", {})).status, 200);
  console.log("PASS: 비로그인401·일반회원403·관리자 메시지 조회 허용");
  const input = {
    title: marker,
    category: "기타",
    status: "진행 중",
    summary: marker,
    tech: "Next.js,Auth.js",
    features: "RBAC,IDOR",
    deployUrl: "",
    githubUrl: "",
    videoUrl: "",
    image: "",
  };
  const created = await admin.send("/api/projects", input);
  assert.equal(created.status, 201);
  projectId = created.data.project.id;
  assert.equal(
    (await a.send(`/api/projects/${projectId}`, input, "PATCH")).status,
    403,
  );
  assert.equal(
    (await a.send(`/api/projects/${projectId}`, undefined, "DELETE")).status,
    403,
  );
  assert.equal(
    (
      await admin.send(
        `/api/projects/${projectId}`,
        { ...input, summary: `${marker}-edited` },
        "PATCH",
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await db
        .collection("projects")
        .findOne({ _id: new mongoose.Types.ObjectId(projectId) })
    ).summary,
    `${marker}-edited`,
  );
  console.log("PASS: 관리자 프로젝트 추가·수정 및 회원 직접 API 호출 차단");
  assert.equal(
    (
      await anon.send(`/api/projects/${projectId}/comments`, {
        content: marker,
      })
    ).status,
    401,
  );
  const written = await a.send(`/api/projects/${projectId}/comments`, {
    content: marker,
    name: "위조한 작성자",
    authorId: "000000000000000000000000",
  });
  assert.equal(written.status, 201);
  const comment = written.data.comments[0];
  assert.equal(comment.authorId, au.id);
  assert.equal(comment.name, marker);
  const path = `/api/projects/${projectId}/comments/${comment.id}`;
  assert.equal(
    (await b.send(path, { content: "attack" }, "PATCH")).status,
    404,
  );
  assert.equal((await b.send(path, undefined, "DELETE")).status, 404);
  let stored = await db
    .collection("projects")
    .findOne({ _id: new mongoose.Types.ObjectId(projectId) });
  assert.equal(stored.comments[0].content, marker);
  assert.equal(
    (await a.send(path, { content: `${marker}-own-edit` }, "PATCH")).status,
    200,
  );
  assert.equal((await a.send(path, undefined, "DELETE")).status, 200);
  console.log(
    "PASS: 작성자 위조 차단·사용자 B의 IDOR 수정/삭제 거부·본인 수정/삭제 성공",
  );
  const legacyId = new mongoose.Types.ObjectId();
  await db.collection("projects").updateOne(
    { _id: new mongoose.Types.ObjectId(projectId) },
    {
      $push: {
        comments: {
          _id: legacyId,
          name: marker,
          content: "legacy",
          createdAt: new Date(),
        },
      },
    },
  );
  const legacyPath = `/api/projects/${projectId}/comments/${legacyId}`;
  assert.equal((await a.send(legacyPath, undefined, "DELETE")).status, 404);
  assert.equal((await admin.send(legacyPath, undefined, "DELETE")).status, 200);
  console.log("PASS: 기존 익명 댓글은 일반회원 변경 불가·관리자 삭제 가능");
  statusBefore = await db
    .collection("currentstatuses")
    .findOne({ key: "wardrobe" });
  const status = {
    summary: marker,
    milestones: [{ title: "권한 검증용 임시 단계", status: "진행 과제" }],
  };
  assert.equal((await a.send("/api/current", status, "PATCH")).status, 403);
  const changed = await admin.send("/api/current", status, "PATCH");
  assert.equal(changed.status, 200);
  statusTouched = true;
  assert.equal(
    (await db.collection("currentstatuses").findOne({ key: "wardrobe" }))
      .summary,
    marker,
  );
  if (statusBefore)
    await db
      .collection("currentstatuses")
      .replaceOne({ key: "wardrobe", summary: marker }, statusBefore);
  else
    await db
      .collection("currentstatuses")
      .deleteOne({ key: "wardrobe", summary: marker });
  statusTouched = false;
  console.log("PASS: 진행 상태 관리자 DB 저장·일반회원 차단 (원래 상태 복원)");
  if (process.env.SECURITY_TESTS === "1") {
    const { enforceLimit } = await import("../lib/rate-limit.ts");
    const { HttpError } = await import("../lib/api.ts");
    const { securityHeaders } = await import("../lib/security-headers.ts");
    for (const path of ["/", "/about", "/projects", "/api/auth/csrf"]) {
      const response = await fetch(base + path);
      assert.equal(response.status, 200);
      for (const [key, value] of Object.entries(securityHeaders))
        assert.equal(response.headers.get(key), value, key);
    }
    assert.equal((await fetch(base + "/api/debug/env")).status, 404);
    console.log("PASS: 페이지·API 보안 헤더 4종 및 디버그 엔드포인트404");
    assert.equal((await anon.send("/api/register", null)).status, 415);
    assert.equal((await anon.send("/api/register", [])).status, 400);
    assert.equal(
      (
        await anon.send("/api/register", {
          name: marker,
          email: { $ne: null },
          password,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await anon.send("/api/messages", {
          name: marker,
          email: emails[0],
          content: { $ne: null },
        })
      ).status,
      400,
    );
    assert.equal(
      (await admin.send("/api/projects", { ...input, category: ["기타"] }))
        .status,
      400,
    );
    assert.equal(
      (
        await admin.send(
          "/api/current",
          { summary: marker, milestones: [null] },
          "PATCH",
        )
      ).status,
      400,
    );
    const oversize = await a.send(`/api/projects/${projectId}/comments`, {
      content: "a".repeat(40000),
    });
    assert.equal(oversize.status, 413);
    const payload = "<img src=x onerror=alert(1)>\n<script>alert(1)</script>";
    const xss = await a.send(`/api/projects/${projectId}/comments`, {
      content: payload,
    });
    assert.equal(xss.status, 201);
    assert.equal(xss.data.comments.at(-1).content, payload);
    const markup = await (await fetch(base + "/projects")).text();
    assert.ok(!markup.includes(payload));
    console.log(
      "PASS: 객체·배열·초대형 입력 거부, 저장된 XSS 문자열 텍스트 렌더링",
    );
    // 서로 다른 요청을 동시에 보내도 회원별 댓글 제한을 넘어서는 저장은 일어나지 않습니다.
    const remaining = 60000 - (Date.now() % 60000);
    if (remaining < 10000)
      await new Promise((resolve) => setTimeout(resolve, remaining + 100));
    const comments = await Promise.all(
      Array.from({ length: 8 }, () =>
        b.send(`/api/projects/${projectId}/comments`, { content: marker }),
      ),
    );
    assert.equal(comments.filter((r) => r.status === 201).length, 5);
    assert.equal(comments.filter((r) => r.status === 429).length, 3);
    assert.ok(
      Number(
        comments.find((r) => r.status === 429).headers.get("retry-after"),
      ) >= 1,
    );
    const messages = await Promise.all(
      Array.from({ length: 5 }, () =>
        anon.send("/api/messages", {
          name: marker,
          email: emails[0],
          content: marker,
        }),
      ),
    );
    assert.equal(messages.filter((r) => r.status === 201).length, 3);
    assert.equal(messages.filter((r) => r.status === 429).length, 2);
    console.log(
      "PASS: 동시 요청에서도 댓글5회·메시지3회까지만 저장, 초과429·Retry-After",
    );
    const loginRemaining = 60000 - (Date.now() % 60000);
    if (loginRemaining < 10000)
      await new Promise((resolve) => setTimeout(resolve, loginRemaining + 100));
    const csrf = (await anon.send("/api/auth/csrf", undefined, "GET")).data
      .csrfToken;
    const loginEmail = `${marker}-missing@example.com`;
    const loginBody = {
      csrfToken: csrf,
      email: loginEmail,
      password: "incorrect-password",
      callbackUrl: base + "/projects",
    };
    for (let n = 0; n < 5; n++) {
      const response = await anon.send(
        "/api/auth/callback/credentials",
        loginBody,
        "POST",
        true,
      );
      assert.notEqual(response.status, 429);
    }
    const blocked = await anon.send(
      "/api/auth/callback/credentials",
      loginBody,
      "POST",
      true,
    );
    assert.equal(blocked.status, 429);
    assert.ok(blocked.data.url.includes("RateLimited"));
    assert.ok(blocked.headers.get("retry-after"));
    // 같은 이메일에 대문자·주변 공백을 넣어도 카운터 우회 불가
    assert.equal(
      (
        await anon.send(
          "/api/auth/callback/credentials",
          { ...loginBody, email: ` ${loginEmail.toUpperCase()} ` },
          "POST",
          true,
        )
      ).status,
      429,
    );
    console.log(
      "PASS: 실제 Auth.js POST 6번째 로그인 차단·이메일 정규화 우회 방지",
    );
    // 60초를 실제로 기다리지 않고 같은 함수에 고정 시각을 주어 윈도우 경계를 검사합니다.
    const now = Math.floor(Date.now() / 60000) * 60000 + 1000;
    for (let n = 0; n < 2; n++)
      await enforceLimit("test-window", marker, 2, 60000, now);
    await assert.rejects(
      () => enforceLimit("test-window", marker, 2, 60000, now),
      (e) => e instanceof HttpError && e.status === 429,
    );
    await enforceLimit("test-window", marker, 2, 60000, now + 60000);
    const bucket = await db
      .collection("ratebuckets")
      .findOne({ _id: { $regex: "^test-window:" } });
    assert.ok(bucket.expiresAt instanceof Date);
    console.log("PASS: 시간 창 경계에서 제한 복구·TTL 만료 필드 확인");
  }
  assert.equal(
    (await admin.send(`/api/projects/${projectId}`, undefined, "DELETE"))
      .status,
    200,
  );
  assert.equal(
    await db
      .collection("projects")
      .countDocuments({ _id: new mongoose.Types.ObjectId(projectId) }),
    0,
  );
  await db
    .collection("users")
    .updateOne({ email: emails[2] }, { $set: { role: "user" } });
  assert.equal((await admin.send("/api/messages/inbox", {})).status, 403);
  console.log("PASS: 프로젝트 삭제·기존 로그인 세션에 권한 회수 반영");
} catch (e) {
  console.error(
    "검증 실패:",
    e instanceof assert.AssertionError ? e.message : e.code || e.name,
  );
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState === 1) {
    const db = mongoose.connection;
    if (statusTouched) {
      if (statusBefore)
        await db
          .collection("currentstatuses")
          .replaceOne({ key: "wardrobe", summary: marker }, statusBefore);
      else
        await db
          .collection("currentstatuses")
          .deleteOne({ key: "wardrobe", summary: marker });
    }
    await db.collection("projects").deleteMany({ title: marker });
    await db.collection("users").deleteMany({ email: { $in: emails } });
    await db
      .collection("messages")
      .deleteMany({ name: marker, content: marker });
    // 테스트 계정·테스트 범위의 카운터만 정리합니다. 운영 IP 카운터는 삭제하지 않습니다.
    await db
      .collection("ratebuckets")
      .deleteMany({
        _id: {
          $regex: `^test-window:.*${createHmac("sha256", process.env.AUTH_SECRET).update(`test-window:${marker}`).digest("hex")}$`,
        },
      });
    if (
      process.env.SECURITY_TESTS === "1" &&
      /(_test|_ci)$/.test(process.env.MONGODB_DB || "")
    )
      await db.collection("ratebuckets").deleteMany({});
    console.log("검증용 계정·프로젝트 정리 완료. 기존 사용자 데이터 유지.");
  }
  await mongoose.disconnect();
}
