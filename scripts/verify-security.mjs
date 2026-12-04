import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());
if (!/(_test|_ci)$/.test(process.env.MONGODB_DB || ""))
  throw new Error(
    "보안 반복 요청 검증은 MONGODB_DB가 _test 또는 _ci로 끝나는 별도 테스트 DB에서 실행해주세요.",
  );
process.env.SECURITY_TESTS = "1";
await import("./verify-auth.mjs");
