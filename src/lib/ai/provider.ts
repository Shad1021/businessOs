/** Provider adapter boundary. Implement the chosen model vendor behind this interface. */
export type AIMessage = { role: 'system' | 'user' | 'assistant'; content: string };
export type AIResponse = { text: string; usage?: { inputTokens?: number; outputTokens?: number } };
export interface AIProvider { generate(messages: AIMessage[], options?: { temperature?: number }): Promise<AIResponse> }
export function getAIProvider(): AIProvider {
  throw new Error('AI provider not configured. Add a provider implementation and credentials.');
}
