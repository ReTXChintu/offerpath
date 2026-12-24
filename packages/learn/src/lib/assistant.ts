import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApi } from '../context';

/**
 * Offerpath's assistant (docs/assistant.md): one conversation, from any page.
 * It answers, or does things in the app and says what it did.
 */

export type AssistantActionType =
  'ADD_TO_TODAY' | 'ADD_EVENT' | 'ADD_PREP_QUESTION' | 'OPEN_PAGE' | 'START_LESSON';

export interface AssistantActionResult {
  type: AssistantActionType;
  ok: boolean;
  summary: string;
  /** Where the result is, for "Open". `page` is one of the assistant's page names. */
  link: { page: string; id?: string } | null;
  /** OPEN_PAGE and START_LESSON: go there at once. */
  navigate: boolean;
}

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

export function useClearAssistant() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('/assistant/messages', { method: 'DELETE' }),
    onSuccess: () => queryClient.setQueryData<AssistantMessage[]>(messagesKey, []),
  });
}
