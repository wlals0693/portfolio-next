import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import UserText from "../components/user-text";
import {
  InputError,
  object,
  text,
  email,
  url,
  choice,
} from "../lib/validation";
import { projectInput } from "../lib/project-input";
import { clientAddress } from "../lib/rate-limit";
test("클라이언트가 임의로 보낸 전달 IP 헤더는 신뢰하지 않는다",()=>{
  const previous=process.env.VERCEL;process.env.VERCEL="1";
  try{
    assert.equal(clientAddress(new Request("https://example.com",{headers:{"x-forwarded-for":"1.2.3.4"}})),"unknown");
    assert.equal(clientAddress(new Request("https://example.com",{headers:{"x-vercel-forwarded-for":"1.2.3.4"}})),"1.2.3.4");
    assert.equal(clientAddress(new Request("https://example.com",{headers:{"x-vercel-forwarded-for":"not-an-ip"}})),"unknown");
  }finally{if(previous===undefined)delete process.env.VERCEL;else process.env.VERCEL=previous;}
});

test("배열·null·객체 연산자를 문자열 입력으로 허용하지 않는다", () => {
  for (const value of [null, [], {}, { $ne: null }, 42])
    assert.throws(() => text(value, 100), InputError);
  for (const value of [null, [], "body"])
    assert.throws(() => object(value), InputError);
  assert.throws(() => choice(["완료"], ["완료"]), InputError);
  assert.throws(() => email({ $ne: null }), InputError);
  assert.equal(email(" MEMBER@EXAMPLE.COM "), "member@example.com");
  assert.throws(() => text("a".repeat(101), 100), InputError);
});
test("프로젝트 구분·상태는 허용된 문자열만 받고 DB 연산자 필드는 전달하지 않는다", () => {
  const p = {
    title: "프로젝트",
    category: "기타",
    status: "완료",
    summary: "설명",
    tech: "React, Next.js",
    features: "기능1\n기능2",
    $set: { role: "admin" },
  };
  assert.throws(() => projectInput({ ...p, category: ["기타"] }), InputError);
  assert.throws(
    () => projectInput({ ...p, status: { $ne: null } }),
    InputError,
  );
  assert.throws(() => projectInput(null), InputError);
  assert.equal("$set" in projectInput(p), false);
});
test("실행 가능한 링크와 인증정보 포함 주소는 거부한다", () => {
  for (const address of [
    "javascript:alert(1)",
    "data:text/html,test",
    "https://user:password@example.com",
  ])
    assert.throws(() => url(address), InputError);
  assert.equal(url("https://example.com"), "https://example.com/");
});
test("실제 댓글·메시지 렌더러가 XSS 문자열과 줄바꿈을 텍스트로 유지한다", () => {
  const payload = "<img src=x onerror=alert(1)>\n<script>alert(1)</script>";
  const html = renderToStaticMarkup(<UserText content={payload} />);
  assert.ok(!html.includes("<img"));
  assert.ok(!html.includes("<script"));
  assert.ok(html.includes("&lt;img"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("\n"));
  assert.ok(html.includes("white-space:pre-wrap"));
});
