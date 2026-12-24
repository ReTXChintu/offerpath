import { writeFile } from 'node:fs/promises';

export async function saveJson(file, data) {
  await writeFile(file, JSON.stringify(data));
}
