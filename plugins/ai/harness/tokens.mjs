/**
 * The lab's token count: one token per four characters, rounded up. That is the
 * usual rule of thumb for English. A real model has its own tokenizer, and the
 * exact number is in the `usage` of its reply.
 */
export const countTokens = (text) => Math.ceil(String(text ?? '').length / 4);
