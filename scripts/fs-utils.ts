import path from "node:path";
import { mkdir, rm } from "node:fs/promises";

export async function ensureDir(dirPath: string): Promise<void> {
  await mkdir(dirPath, { recursive: true });
}

export async function readText(filePath: string): Promise<string> {
  return Bun.file(filePath).text();
}

export async function writeText(filePath: string, content: string): Promise<void> {
  await ensureDir(path.dirname(filePath));
  await Bun.write(filePath, content);
}

export async function writeTextIfChanged(filePath: string, content: string): Promise<void> {
  const file = Bun.file(filePath);

  if (await file.exists()) {
    const current = await file.text();
    if (current === content) {
      return;
    }
  }

  await writeText(filePath, content);
}

export async function removePath(targetPath: string): Promise<void> {
  await rm(targetPath, { recursive: true, force: true });
}
