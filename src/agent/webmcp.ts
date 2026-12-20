import { runAgentAction, type AgentActionContext, type AgentToolName } from './actions';

type ToolDefinition = { name: AgentToolName; description: string; inputSchema: Record<string, unknown>; execute: (input: unknown) => Promise<unknown> };
type ModelContext = { registerTool?: (tool: ToolDefinition) => void | Promise<void>; unregisterTool?: (name: string) => void | Promise<void> };
export type AgentRegistration = { supported: boolean; reason: string; dispose: () => void };

const nonEmptyId = { type: 'string', minLength: 1, maxLength: 64 };
const toolDefinitions: Array<Omit<ToolDefinition, 'execute'>> = [
  { name: 'query_data', description: 'Query validated public job-market rows and return aggregate counts only. No individual postings are returned.', inputSchema: { type: 'object', additionalProperties: false, required: ['query'], properties: { query: { type: 'object' } } } },
  { name: 'create_chart', description: 'Add a chart using a validated chart specification to the visible dashboard.', inputSchema: { type: 'object', additionalProperties: false, required: ['chart'], properties: { chart: { type: 'object' } } } },
  { name: 'update_chart', description: 'Update the title, visualization, query, or layout of an existing dashboard chart.', inputSchema: { type: 'object', additionalProperties: false, required: ['id', 'patch'], properties: { id: nonEmptyId, patch: { type: 'object' } } } },
  { name: 'remove_chart', description: 'Remove a chart from the visible dashboard by chart ID.', inputSchema: { type: 'object', additionalProperties: false, required: ['id'], properties: { id: nonEmptyId } } },
  { name: 'move_chart', description: 'Reorder or resize a dashboard chart using bounded grid columns, rows, and order.', inputSchema: { type: 'object', additionalProperties: false, required: ['id'], properties: { id: nonEmptyId, columns: { type: 'integer', minimum: 3, maximum: 12 }, rows: { type: 'integer', minimum: 2, maximum: 8 }, order: { type: 'integer', minimum: 0, maximum: 100 } } } },
];

export async function registerWebMcp(context: AgentActionContext, doc: Document = document, nav: Navigator = navigator): Promise<AgentRegistration> {
  const modelContext = (doc as Document & { modelContext?: ModelContext }).modelContext
    ?? (nav as Navigator & { modelContext?: ModelContext }).modelContext;
  if (!modelContext || typeof modelContext.registerTool !== 'function') {
    return { supported: false, reason: 'This browser does not expose the current WebMCP document.modelContext API.', dispose: () => undefined };
  }
  const registered: AgentToolName[] = [];
  try {
    for (const definition of toolDefinitions) {
      await modelContext.registerTool({ ...definition, execute: (input) => runAgentAction(definition.name, input, context) });
      registered.push(definition.name);
    }
    return { supported: true, reason: 'Dashboard tools are available to compatible browser agents.', dispose: () => { for (const name of registered) void modelContext.unregisterTool?.(name); } };
  } catch (error) {
    for (const name of registered) void modelContext.unregisterTool?.(name);
    return { supported: false, reason: error instanceof Error ? `WebMCP registration failed: ${error.message}` : 'WebMCP registration failed.', dispose: () => undefined };
  }
}
