export async function* readText(body) {
  const decoder = new TextDecoder();
  for await (const chunk of body) {
    // Works only if every chunk happens to be exactly whole events.
    for (const line of decoder.decode(chunk).split('\n')) {
      if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
      yield JSON.parse(line.slice(6)).choices[0].delta.content;
    }
  }
}
