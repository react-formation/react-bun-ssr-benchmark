export interface ParsedFrontmatter {
  [key: string]: string;
}

export interface ParsedMarkdownFile {
  frontmatter: ParsedFrontmatter;
  body: string;
}

export function parseMarkdownWithFrontmatter(raw: string): ParsedMarkdownFile {
  if (!raw.startsWith("---\n")) {
    throw new Error("Missing frontmatter block");
  }

  const end = raw.indexOf("\n---\n", 4);
  if (end < 0) {
    throw new Error("Unterminated frontmatter block");
  }

  const frontmatterLines = raw.slice(4, end).split("\n");
  const frontmatter: ParsedFrontmatter = {};

  for (const line of frontmatterLines) {
    const separator = line.indexOf(":");
    if (separator < 0) {
      continue;
    }

    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    frontmatter[key] = value;
  }

  return {
    frontmatter,
    body: raw.slice(end + 5),
  };
}

export function parseTags(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map(tag => tag.trim())
    .filter(Boolean);
}

export function countMarkdownHeadings(markdownBody: string, depths: number[]): number {
  const allowedDepths = new Set(depths);

  return markdownBody
    .split(/\r?\n/)
    .filter(line => {
      const match = /^(#{1,6})\s+/.exec(line);
      return Boolean(match) && allowedDepths.has(match![1].length);
    })
    .length;
}

export function countFencedCodeBlocks(markdownBody: string): number {
  const fenceCount = markdownBody.match(/^```/gm)?.length ?? 0;
  return Math.floor(fenceCount / 2);
}
