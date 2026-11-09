export interface ToolCall {
  name: string;
  arg: string;
  result: string;
}

export const CHAT = {
  user: 'Why does process() keep retrying when the repository raises a ValueError?',
  toolCalls: [
    { name: 'read_file', arg: 'src/orders/service.py', result: '48 lines' },
    { name: 'grep', arg: '"except" src/orders', result: '2 matches' },
  ] satisfies ToolCall[],
  thought: 'Checking which exceptions the retry loop catches…',
  agentIntro: 'It does not retry on ValueError. The loop only catches ',
  agentCode: 'ConnectionError',
  agentOutro: ', so any other exception propagates after the first attempt. The test fails because the fake repository raises ',
  agentCode2: 'OSError',
  agentEnd: ', which is not caught either.',
  snippet: `except (ConnectionError, OSError) as exc:
    delay = 0.5 * 2 ** attempt`,
  chips: ['service.py', 'Selection · 4 lines', 'Problems · 3'],
  model: 'gemini-3-pro',
  thinking: 'medium',
};
