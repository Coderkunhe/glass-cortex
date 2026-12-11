import AppShell from "@/components/layout/AppShell";
import McpShell from "@/components/mcp/McpShell";

/**
 * MCP 工具沙盒页面 (/mcp)。
 * Server Component — 将 McpShell 客户端组件包裹在 AppShell 布局中。
 */
export default function McpPage() {
  return (
    <AppShell>
      <McpShell />
    </AppShell>
  );
}
