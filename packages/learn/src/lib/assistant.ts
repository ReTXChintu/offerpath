import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApi } from '../context';

/**
 * Offerpath's assistant (docs/assistant.md): one conversation, from any page.
 * It answers, or does things in the app and says what it did.
 */

export type AssistantActionType =
  'ADD_TO_TODAY' | 'ADD_EVENT' | 'ADD_PREP_QUESTION' | 'OPEN_PAGE' | 'START_LESSON';

/**
 * `proposed`: waiting for the user's Confirm or Cancel (nothing ran yet);
 * `done` / `failed`: it ran; `cancelled`: the user said no; `deciding`: a
 * decision is being carried out. None on messages from before the confirm step.
 */
export type AssistantActionStatus = 'proposed' | 'done' | 'failed' | 'cancelled' | 'deciding';

export interface AssistantActionResult {
  type: AssistantActionType;
  ok: boolean;
  /** What happened, or for a proposal what will happen. */
  summary: string;
  /** Where the result is, for "Open". `page` is one of the assistant's page names. */
  link: { page: string; id?: string } | null;
  /** OPEN_PAGE and START_LESSON: go there once it has run. */
  navigate: boolean;
  status?: AssistantActionStatus;
}

/** OPEN_PAGE and START_LESSON only take the user somewhere; the rest change something. */
export const isNavigationAction = (type: AssistantActionType): boolean =>
  type === 'OPEN_PAGE' || type === 'START_LESSON';

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions: AssistantActionResult[];
  createdAt: string;
}

export interface AskAssistant {
  message: string;
  page?: string | null;
  screen?: string | null;
  /** Propose actions instead of running them; each waits for Confirm. */
  confirm?: boolean;
}

export interface DecideAssistantAction {
  messageId: string;
  index: number;
  decision: 'confirm' | 'cancel';
}

const messagesKey = ['assistant', 'messages'] as const;

export function useAssistantMessages(enabled: boolean): UseQueryResult<AssistantMessage[]> {
  const api = useApi();
  return useQuery({
    queryKey: messagesKey,
    queryFn: async () =>
      (await api<{ messages: AssistantMessage[] }>('/assistant/messages')).messages,
    enabled,
  });
}

/** Asks; on an answer, the thread grows and whatever the actions changed is read again. */
export function useAskAssistant() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AskAssistant) =>
      (
        await api<{ messages: AssistantMessage[] }>('/assistant/messages', {
          method: 'POST',
          body: input,
        })
      ).messages,
    onSuccess: (added) => {
      queryClient.setQueryData<AssistantMessage[]>(messagesKey, (old) => [
        ...(old ?? []),
        ...added,
      ]);
      if (added.some((m) => m.actions.some((a) => a.ok && a.type !== 'OPEN_PAGE'))) {
        void queryClient.invalidateQueries({
          predicate: (query) => query.queryKey[0] !== 'assistant',
        });
      }
    },
  });
}

/**
 * Confirms (runs) or cancels one proposed action. The message comes back
 * with that action's outcome; a confirmed change makes the pages read again.
 */
export function useDecideAssistantAction() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ messageId, index, decision }: DecideAssistantAction) =>
      (
        await api<{ message: AssistantMessage }>(
          `/assistant/messages/${encodeURIComponent(messageId)}/actions/${index}`,
          { method: 'POST', body: { decision } },
        )
      ).message,
    onSuccess: (message, { index, decision }) => {
      queryClient.setQueryData<AssistantMessage[]>(messagesKey, (old) =>
        (old ?? []).map((m) => (m.id === message.id ? message : m)),
      );
      const outcome = message.actions[index];
      if (decision === 'confirm' && outcome?.ok && !isNavigationAction(outcome.type)) {
        void queryClient.invalidateQueries({
          predicate: (query) => query.queryKey[0] !== 'assistant',
        });
      }
    },
  });
}

export function useClearAssistant() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('/assistant/messages', { method: 'DELETE' }),
    onSuccess: () => queryClient.setQueryData<AssistantMessage[]>(messagesKey, []),
  });
}
