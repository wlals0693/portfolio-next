export class InputError extends Error {}
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new InputError("JSON 객체를 입력해주세요.");
  return value as Record<string, unknown>;
}
export function text(value: unknown, max: number, required = true) {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    throw new InputError("입력값과 글자 수를 확인해주세요.");
  return value.trim();
}
export function choice(value: unknown, allowed: readonly string[]) {
  if (typeof value !== "string" || !allowed.includes(value))
    throw new InputError("허용된 항목을 선택해주세요.");
  return value;
}
export function email(value: unknown) {
  const v = text(value, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
    throw new InputError("이메일 주소를 확인해주세요.");
  return v;
}
export function url(value: unknown, required = false) {
  const v = text(value ?? "", 2048, required);
  if (!v) return "";
  try {
    const p = new URL(v);
    if (!["https:", "http:"].includes(p.protocol) || p.username || p.password)
      throw 0;
    return p.href;
  } catch {
    throw new InputError(
      "사용자 인증정보가 없는 http 또는 https 주소를 입력해주세요.",
    );
  }
}
