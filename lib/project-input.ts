import { text, url, choice, object } from "./validation";
export function projectInput(raw: unknown) {
  const b = object(raw);
  const list = (v: unknown) =>
    text(v, 2000)
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
  return {
    title: text(b.title, 100),
    category: choice(b.category, ["웹 프로젝트", "프로그램", "기타"]),
    status: choice(b.status, ["진행 중", "완료"]),
    summary: text(b.summary, 500),
    tech: list(b.tech),
    features: list(b.features),
    deployUrl: url(b.deployUrl),
    githubUrl: url(b.githubUrl),
    videoUrl: url(b.videoUrl),
    image: url(b.image),
  };
}
