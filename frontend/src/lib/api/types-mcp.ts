/** MCP 工具调用领域类型 — Phase 71。
 *
 * 对应 api/schemas.py 的 3 个 Mcp* 模型。
 */

/** 工具注册表条目——工具名 + 描述 + JSON Schema 参数定义。
 *  ``inputSchema`` 为协议标准字段（camelCase），与后端序列化对齐。 */
export interface McpToolInfo {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

/** POST /mcp/call 请求体——指定要调用的工具 + 参数。 */
export interface McpToolCallRequest {
  tool_name: string;
  arguments: Record<string, unknown>;
}

/** POST /mcp/call 响应——工具调用结果（工具名 + 命中数 + 原始结果列表）。 */
export interface McpToolCallResponse {
  tool_name: string;
  count: number;
  result: Record<string, unknown>[];
}
