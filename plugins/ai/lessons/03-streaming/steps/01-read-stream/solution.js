export async function* readText(body) {
  const decoder = new TextDecoder();
  let unfinished = '';
  for await (const chunk of body) {
    unfinished += decoder.decode(chunk, { stream: true });
    const lines = unfinished.split('\n');
    unfinished = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      const text = JSON.parse(data).choices[0]?.delta?.content;
      if (text) yield text;
    }
  }
  throw Object.assign(new Error('The answer broke off.'), { code: 'BROKEN_OFF' });
}
