import { answerSlidey, cleanMessage, MAX_TURNS, trimHistory } from '@/lib/slidey-client';
import type { AskAi, SlideyToolPick, SlideyTurn } from '@/lib/slidey-client';

/** Slidey's first words in the panel (not sent to the AI). */
export const GREETING =
  'Hi, I am Slidey, the AI helper of SlideDeck. Tell me what you want to change in your slides and I will point you to the right tool.';

/** The privacy line of the panel. */
export const PRIVACY = 'Slidey sees only what you type here, never your slides.';

/** Example messages, as chips in the panel and under the home hero. */
export const EXAMPLES = [
  'Make my deck look professional',
  'Translate my slides into Hindi',
  'My file is too big to email',
] as const;

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  tools?: SlideyToolPick[];
  source?: 'ai' | 'rules';
}

/** The conversation's turns (what the AI sees), last `MAX_TURNS` only. */
export const historyOf = (messages: readonly ChatMessage[]): SlideyTurn[] =>
  trimHistory(messages.map((m) => ({ role: m.role, text: m.text })));

/** Keeps the last `MAX_TURNS` messages: nothing older is kept anywhere. */
export const keepRecent = (messages: readonly ChatMessage[]): ChatMessage[] =>
  messages.slice(-MAX_TURNS);

let nextId = 1;
const id = () => nextId++;

/** The visitor's message added (null when it is empty after cleaning). */
export function addUser(
  messages: readonly ChatMessage[],
  text: string,
): { messages: ChatMessage[]; text: string } | null {
  const clean = cleanMessage(text);
  if (!clean) return null;
  return {
    messages: keepRecent([...messages, { id: id(), role: 'user', text: clean }]),
    text: clean,
  };
}

/** Asks Slidey about the conversation (its last message is the visitor's) and adds the answer. */
export async function reply(
  messages: readonly ChatMessage[],
  ask?: AskAi | null,
): Promise<ChatMessage[]> {
  const answer = await answerSlidey(historyOf(messages), ask);
  return keepRecent([
    ...messages,
    {
      id: id(),
      role: 'assistant',
      text: answer.reply,
      tools: answer.tools,
      source: answer.source,
    },
  ]);
}
