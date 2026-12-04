// 사용자 작성 내용은 HTML로 해석하지 않고 React 텍스트 노드로 표시합니다.
export default function UserText({ content }: { content: string }) {
  return (
    <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
      {content}
    </p>
  );
}
