import { exactSnapshot } from './replay-identity.js'
import type { TraceFileV1, ToolCallRecord } from './types.js'

/** One recorder per run. Wrap OpenAI tool options before tool(), or a Vercel tool map. */
export function captureTools() {
  const calls: ToolCallRecord[] = []
  function wrap<T extends object>(name: string, tool: T): T {
    if (!name.trim() || !('execute' in tool) || typeof tool.execute !== 'function') {
      throw Error('Expected a named tool with an execute callback')
    }
    const execute = tool.execute
    const thisTool = { ...tool, execute(this: unknown, ...args: unknown[]) {
      const input = args[0] === undefined ? {} : exactSnapshot(args[0])
      if (!input || typeof input !== 'object' || Array.isArray(input) || Object.hasOwn(input, '__proto__')) {
        throw Error('Expected JSON object tool input')
      }
      calls.push({name, args: input as Record<string, unknown>})
      return Reflect.apply(execute, this === thisTool ? tool : this, args)
    }}
    return thisTool
  }
  return {
    openai<T extends {name: string; execute: Function}>(options: T): T {
      return wrap(options.name, options)
    },
    vercel<T extends Record<string, object>>(tools: T): T {
      return Object.fromEntries(Object.entries(tools).map(([name, tool]) => [name, wrap(name, tool)])) as T
    },
    trace(): TraceFileV1 { return {version: 1, calls: exactSnapshot(calls)} },
  }
}
