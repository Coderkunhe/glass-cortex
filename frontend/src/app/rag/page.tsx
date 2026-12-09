import AppShell from "@/components/layout/AppShell";
import RagShell from "@/components/rag/RagShell";

/**
 * RAG 外部文档库页面 (/rag)。
 * Server Component — 将 RagShell 客户端组件包裹在 AppShell 布局中。
 */
export default function RagPage() {
  return (
    <AppShell>
      <RagShell />
    </AppShell>
  );
}
