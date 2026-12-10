/**
 * Thin LLM transport layer. The agent logic in claudeProvider.ts doesn't care
 * which one it gets:
 *  - SampleClient: runs inside a claude.ai artifact, on the viewer's own Claude
 *    account, through the page's `sample` capability (no API key).
 *  - AnthropicClient: calls the Messages API directly with a key the player
 *    pastes in (for self-hosting on GitHub Pages, Vercel, etc.).
 */

export interface LlmTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** Return plain data, or throw an Error to send the message back to the model as a tool error. */
  execute: (input: Record<string, unknown>) => unknown | Promise<unknown>;
}

export interface RunToolsArgs {
  prompt: string;
  tools: LlmTool[];
  /** Streamed narration between tool rounds. */
  onText?: (delta: string) => void;
  signal?: AbortSignal;
}

export interface LlmClient {
  readonly label: string;
  runTools(args: RunToolsArgs): Promise<string>;
  json<T>(prompt: string, signal?: AbortSignal): Promise<T>;
}

export type Speed = 'quick' | 'default';

// ---------- claude.ai artifact runtime ----------

type SampleFn = ((input: string, opts?: Record<string, unknown>) => Promise<{ text: string }>) & {
  json: <T>(input: string, opts?: Record<string, unknown>) => Promise<T>;
};

declare global {
  interface Window {
    claude?: { use: (name: string) => Promise<unknown> };
  }
}

/** Resolves the artifact `sample` capability, or null when not running inside Claude. */
export async function detectSample(): Promise<SampleFn | null> {
  if (typeof window === 'undefined' || !window.claude?.use) return null;
  try {
    return ((await window.claude.use('sample')) as SampleFn | null) ?? null;
  } catch {
    return null;
  }
}

export class SampleClient implements LlmClient {
  readonly label = 'Claude (your claude.ai account)';
  private sample: SampleFn;
  private speed: Speed;
  constructor(sample: SampleFn, speed: Speed) {
    this.sample = sample;
    this.speed = speed;
  }

  async runTools({ prompt, tools, onText, signal }: RunToolsArgs): Promise<string> {
    const { text } = await this.sample(prompt, {
      modelTier: this.speed,
      signal,
      onText: onText ? ({ delta }: { delta: string }) => onText(delta) : undefined,
      tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, execute: t.execute })),
    });
    return text;
  }

  json<T>(prompt: string, signal?: AbortSignal): Promise<T> {
    return this.sample.json<T>(prompt, { modelTier: 'quick', signal, cache: false });
  }
}

// ---------- Direct Anthropic API ----------

interface ContentBlock {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
}

export class AnthropicClient implements LlmClient {
  readonly label = 'Claude API (your key)';
  private apiKey: string;
  private model: string;
  private maxSteps: number;
  constructor(apiKey: string, model: string, maxSteps = 10) {
    this.apiKey = apiKey;
    this.model = model;
    this.maxSteps = maxSteps;
  }

  private async call(body: Record<string, unknown>, signal?: AbortSignal) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({ model: this.model, max_tokens: 1500, ...body }),
    });
    if (!res.ok) throw new Error(`Claude API ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return (await res.json()) as { content: ContentBlock[]; stop_reason: string };
  }

  async runTools({ prompt, tools, onText, signal }: RunToolsArgs): Promise<string> {
    const messages: { role: string; content: unknown }[] = [{ role: 'user', content: prompt }];
    const apiTools = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema }));
    let transcript = '';
    for (let step = 0; step < this.maxSteps; step++) {
      const res = await this.call({ messages, tools: apiTools }, signal);
      messages.push({ role: 'assistant', content: res.content });
      for (const b of res.content) if (b.type === 'text' && b.text) {
        transcript += b.text + '\n\n';
        onText?.(b.text + '\n\n');
      }
      const uses = res.content.filter((b) => b.type === 'tool_use');
      if (!uses.length) return transcript;
      const results = [];
      for (const u of uses) {
        const tool = tools.find((t) => t.name === u.name);
        try {
          if (!tool) throw new Error(`Unknown tool ${u.name}`);
          const out = await tool.execute(u.input ?? {});
          results.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(out) });
        } catch (e) {
          results.push({ type: 'tool_result', tool_use_id: u.id, content: `Error: ${(e as Error).message}`, is_error: true });
        }
      }
      messages.push({ role: 'user', content: results });
    }
    return transcript;
  }

  async json<T>(prompt: string, signal?: AbortSignal): Promise<T> {
    const res = await this.call({ messages: [{ role: 'user', content: prompt + '\n\nReply with only the JSON.' }] }, signal);
    const text = res.content.map((b) => b.text ?? '').join('');
    return parseJsonLoose<T>(text);
  }
}

export function parseJsonLoose<T>(text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fence) return JSON.parse(fence[1]) as T;
    const start = text.search(/[[{]/);
    const end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
    if (start >= 0 && end > start) return JSON.parse(text.slice(start, end + 1)) as T;
    throw new Error('No JSON in reply');
  }
}
