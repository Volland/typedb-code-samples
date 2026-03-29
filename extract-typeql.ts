/**
 * Extracts all TypeQL code blocks from the book manuscript files.
 * Outputs them as individual .tql files organized by chapter,
 * plus a manifest.json index for addressability.
 */

import * as fs from "fs";
import * as path from "path";

interface CodeBlock {
  /** e.g. "ch05-installation" */
  chapterId: string;
  /** Chapter title from the first heading */
  chapterTitle: string;
  /** 1-based index within the chapter */
  index: number;
  /** The raw TypeQL source */
  source: string;
  /** Line number in the manuscript file where the block starts */
  lineNumber: number;
  /** Manuscript file path (relative to project root) */
  manuscriptFile: string;
  /** Classified type: schema, insert, query, or mixed */
  type: "schema" | "insert" | "query" | "mixed";
  /** Whether this block contains a `define` statement */
  hasDefine: boolean;
  /** Whether this block contains an `insert` statement */
  hasInsert: boolean;
  /** Whether this block contains `match`/`fetch`/`get`/`reduce` */
  hasQuery: boolean;
  /** Output filename */
  filename: string;
}

const MANUSCRIPT_DIR = path.resolve(__dirname, "../../manuscript");
const OUTPUT_DIR = path.resolve(__dirname);

function classifyBlock(source: string): Pick<CodeBlock, "type" | "hasDefine" | "hasInsert" | "hasQuery"> {
  const lines = source.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && !l.startsWith("//"));
  const hasDefine = lines.some((l) => /^define\b/.test(l));
  const hasInsert = lines.some((l) => /^insert\b/.test(l));
  const hasQuery = lines.some((l) => /^(match|fetch|get|reduce|group)\b/.test(l));

  let type: CodeBlock["type"];
  if (hasDefine && !hasInsert && !hasQuery) type = "schema";
  else if (hasInsert && !hasDefine) type = "insert";
  else if (hasQuery && !hasDefine && !hasInsert) type = "query";
  else if (hasDefine && (hasQuery || hasInsert)) type = "mixed";
  else type = "query"; // fragments default to query

  return { type, hasDefine, hasInsert, hasQuery };
}

function extractChapterId(filename: string): string {
  const base = path.basename(filename, ".md");
  return `ch${base}`;
}

function extractChapterTitle(content: string): string {
  const match = content.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : "Untitled";
}

function extractTypeQLBlocks(filePath: string): CodeBlock[] {
  const content = fs.readFileSync(filePath, "utf-8");
  const lines = content.split("\n");
  const chapterId = extractChapterId(path.basename(filePath));
  const chapterTitle = extractChapterTitle(content);
  const manuscriptFile = `manuscript/${path.basename(filePath)}`;

  const blocks: CodeBlock[] = [];
  let inBlock = false;
  let blockLines: string[] = [];
  let blockStartLine = 0;
  let index = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (!inBlock) {
      // Match both ```typeql and ```{lang=typeql}
      if (/^```(typeql|\{lang=typeql\})/.test(line.trim())) {
        inBlock = true;
        blockLines = [];
        blockStartLine = i + 1; // 1-based
      }
    } else {
      if (line.trim() === "```") {
        inBlock = false;
        index++;
        const source = blockLines.join("\n").trim();
        if (source.length > 0) {
          const classification = classifyBlock(source);
          const filename = `${chapterId}_${String(index).padStart(2, "0")}_${classification.type}.tql`;
          blocks.push({
            chapterId,
            chapterTitle,
            index,
            source,
            lineNumber: blockStartLine,
            manuscriptFile,
            filename,
            ...classification,
          });
        }
      } else {
        blockLines.push(line);
      }
    }
  }

  return blocks;
}

function main() {
  // Find all manuscript .md files
  const files = fs.readdirSync(MANUSCRIPT_DIR)
    .filter((f) => f.endsWith(".md"))
    .sort();

  const allBlocks: CodeBlock[] = [];

  for (const file of files) {
    const filePath = path.join(MANUSCRIPT_DIR, file);
    const blocks = extractTypeQLBlocks(filePath);
    allBlocks.push(...blocks);
  }

  // Group by chapter for directory creation
  const byChapter = new Map<string, CodeBlock[]>();
  for (const block of allBlocks) {
    const existing = byChapter.get(block.chapterId) || [];
    existing.push(block);
    byChapter.set(block.chapterId, existing);
  }

  // Write individual .tql files organized by chapter
  for (const [chapterId, blocks] of byChapter) {
    const chapterDir = path.join(OUTPUT_DIR, chapterId);
    fs.mkdirSync(chapterDir, { recursive: true });

    for (const block of blocks) {
      const header = [
        `# Source: ${block.manuscriptFile}:${block.lineNumber}`,
        `# Chapter: ${block.chapterTitle}`,
        `# Block: ${block.index} | Type: ${block.type}`,
        ``,
      ].join("\n");

      fs.writeFileSync(
        path.join(chapterDir, block.filename),
        header + block.source + "\n"
      );
    }
  }

  // Build manifest
  const manifest = {
    generatedAt: new Date().toISOString(),
    totalBlocks: allBlocks.length,
    chapters: Object.fromEntries(
      Array.from(byChapter.entries()).map(([chapterId, blocks]) => [
        chapterId,
        {
          title: blocks[0].chapterTitle,
          manuscriptFile: blocks[0].manuscriptFile,
          blockCount: blocks.length,
          blocks: blocks.map((b) => ({
            filename: b.filename,
            type: b.type,
            lineNumber: b.lineNumber,
            hasDefine: b.hasDefine,
            hasInsert: b.hasInsert,
            hasQuery: b.hasQuery,
          })),
        },
      ])
    ),
  };

  fs.writeFileSync(
    path.join(OUTPUT_DIR, "manifest.json"),
    JSON.stringify(manifest, null, 2)
  );

  // Print summary
  console.log(`\nExtracted ${allBlocks.length} TypeQL code blocks from ${files.length} files\n`);
  for (const [chapterId, blocks] of byChapter) {
    const schemas = blocks.filter((b) => b.hasDefine).length;
    const inserts = blocks.filter((b) => b.hasInsert).length;
    const queries = blocks.filter((b) => b.hasQuery).length;
    console.log(`  ${chapterId}: ${blocks.length} blocks (${schemas} schema, ${inserts} insert, ${queries} query)`);
  }
  console.log(`\nManifest written to ${path.join(OUTPUT_DIR, "manifest.json")}`);
}

main();
