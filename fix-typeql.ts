/**
 * Automated TypeQL 3.x syntax fixer — Round 2.
 *
 * Reads manuscript .md files, finds TypeQL code blocks, and applies
 * systematic fixes for TypeDB 3.x compatibility.
 *
 * Usage:
 *   npx tsx fix-typeql.ts              # Preview changes (dry run)
 *   npx tsx fix-typeql.ts --apply      # Apply changes to manuscript files
 */

import * as fs from "fs";
import * as path from "path";

const MANUSCRIPT_DIR = path.resolve(__dirname, "../../manuscript");
const APPLY = process.argv.includes("--apply");

function fixTypeQLBlock(code: string, context: { file: string; line: number }): { code: string; fixes: string[] } {
  const fixes: string[] = [];
  let result = code;

  // ---- FIX: fetch $var1, $var2; → fetch { $var1.*, $var2.* }; ----
  result = result.replace(
    /^(\s*)fetch\s+(\$\w+(?:\s*,\s*\$\w+)+)\s*;/gm,
    (match, indent, vars) => {
      const varList = vars.split(",").map((v: string) => `${v.trim()}.*`).join(", ");
      fixes.push("fetch multi-var → fetch { var.* }");
      return `${indent}fetch { ${varList} };`;
    }
  );

  // ---- FIX: fetch $var; → fetch { $var.* }; (single var) ----
  result = result.replace(
    /^(\s*)fetch\s+(\$\w+)\s*;/gm,
    (match, indent, varName) => {
      fixes.push(`fetch entity → fetch { ${varName}.* }`);
      return `${indent}fetch { ${varName}.* };`;
    }
  );

  // ---- FIX: fetch\n  $var: []; → fetch { $var.* }; ----
  result = result.replace(
    /^(\s*)fetch\s*\n\s*(\$\w+)\s*:\s*\[\s*\]\s*;/gm,
    (match, indent, varName) => {
      fixes.push("fetch var:[] → fetch { var.* }");
      return `${indent}fetch { $${varName.replace('$','')}.* };`;
    }
  );

  // ---- FIX: multi-line fetch with colon syntax ----
  // fetch
  //   $person: [name, age],
  //   $company: [name];
  result = result.replace(
    /^(\s*)fetch\s*\n((?:\s+\$\w+\s*:\s*\[[^\]]*\]\s*[,;]\s*\n?)+)/gm,
    (match, indent, body) => {
      const pairs = [...body.matchAll(/\$(\w+)\s*:\s*\[([^\]]*)\]/g)];
      const parts: string[] = [];
      for (const p of pairs) {
        if (p[2].trim() === "") {
          parts.push(`$${p[1]}.*`);
        } else {
          const attrs = p[2].split(",").map((a: string) => `$${p[1]}.${a.trim()}`);
          parts.push(...attrs);
        }
      }
      fixes.push("fetch colon syntax → fetch { var.attr }");
      return `${indent}fetch { ${parts.join(", ")} };`;
    }
  );

  // ---- FIX: fetch\n  $var.attr as alias, ... ; → fetch { "alias": $var.attr }; ----
  result = result.replace(
    /^(\s*)fetch\s*\n((?:\s*\$[\w.]+\s+as\s+[\w_]+\s*[,;]\s*\n?)+)/gm,
    (match, indent, body) => {
      const pairs = [...body.matchAll(/(\$[\w.]+)\s+as\s+([\w_]+)/g)];
      const parts = pairs.map(p => `"${p[2]}": ${p[1]}`);
      fixes.push("fetch as → fetch { key: val }");
      return `${indent}fetch { ${parts.join(", ")} };`;
    }
  );

  // ---- FIX: fetch\n  key: $var; → fetch { "key": $var }; ----
  result = result.replace(
    /^(\s*)fetch\s*\n((?:\s+[\w-]+\s*:\s*\$\w+\s*[,;]\s*\n?)+)/gm,
    (match, indent, body) => {
      const pairs = [...body.matchAll(/([\w-]+)\s*:\s*(\$\w+)/g)];
      const parts = pairs.map(p => `"${p[1]}": ${p[2]}.*`);
      fixes.push("fetch key:var → fetch { key: var.* }");
      return `${indent}fetch { ${parts.join(", ")} };`;
    }
  );

  // ---- FIX: fetch { "key": $var, ... } where $var is entity, not attribute ----
  // This is tricky — $var without .attr should become $var.*
  // But only if it's in a fetch { } block and doesn't already have a dot
  result = result.replace(
    /^(\s*fetch\s*\{[^}]*)\b(\$\w+)(?!\.\w)(\s*[,}])/gm,
    (match, prefix, varName, suffix) => {
      // Don't touch if already has .* or .attr
      if (prefix.includes(varName + ".")) return match;
      fixes.push(`fetch var in {} → var.*: ${varName}`);
      return `${prefix}${varName}.*${suffix}`;
    }
  );

  // ---- FIX: delete $x isa type; → delete $x; ----
  result = result.replace(
    /^(\s*)delete\s*\n?\s*(\$\w+)\s+isa\s+[\w-]+\s*;/gm,
    (match, indent, varName) => {
      fixes.push(`delete isa → delete: ${varName}`);
      return `${indent}delete ${varName};`;
    }
  );

  // ---- FIX: reduce count; → reduce $count = count; ----
  result = result.replace(
    /^(\s*)reduce\s+count\s*;/gm,
    (match, indent) => {
      fixes.push("reduce count → reduce $count = count");
      return `${indent}reduce $count = count;`;
    }
  );

  // ---- FIX: reduce sum($x); etc → reduce $sum = sum($x); ----
  result = result.replace(
    /^(\s*)reduce\s+(sum|min|max|mean|std|median)\((\$\w+)\)\s*;/gm,
    (match, indent, op, varName) => {
      fixes.push(`reduce ${op} → reduce $${op} = ${op}`);
      return `${indent}reduce $${op} = ${op}(${varName});`;
    }
  );

  // ---- FIX: group $x;\nreduce count; → reduce $count = count groupby $x; ----
  result = result.replace(
    /^(\s*)group\s+(\$\w+)\s*;\s*\n\s*reduce\s+count\s*;/gm,
    (match, indent, groupVar) => {
      fixes.push("group+reduce → reduce groupby");
      return `${indent}reduce $count = count groupby ${groupVar};`;
    }
  );

  result = result.replace(
    /^(\s*)group\s+(\$\w+)\s*;\s*\n\s*reduce\s+(sum|min|max|mean|std|median)\((\$\w+)\)\s*;/gm,
    (match, indent, groupVar, op, valVar) => {
      fixes.push(`group+reduce ${op} → reduce groupby`);
      return `${indent}reduce $${op} = ${op}(${valVar}) groupby ${groupVar};`;
    }
  );

  // ---- FIX: get $x, $y; → select $x, $y; ----
  result = result.replace(
    /^(\s*)get\s+(\$[\w, $]+)\s*;/gm,
    (match, indent, vars) => {
      fixes.push("get → select");
      return `${indent}select ${vars};`;
    }
  );

  // ---- FIX: $person owns attr $val in match → $person has attr $val ----
  if (/^\s*match\b/m.test(result)) {
    result = result.replace(
      /(\$\w+)\s+owns\s+([\w-]+)\s+(\$\w+)/g,
      (match, entity, attr, val) => {
        fixes.push(`owns → has in match: ${entity} ${attr}`);
        return `${entity} has ${attr} ${val}`;
      }
    );
  }

  // ---- FIX: entity X sub Y @abstract → entity X @abstract sub Y ----
  result = result.replace(
    /^(\s*(?:entity|relation|attribute)\s+[\w-]+)\s+(sub\s+[\w-]+)\s+(@abstract)/gm,
    (match, prefix, sub, abs) => {
      fixes.push("@abstract after sub → before sub");
      return `${prefix} ${abs}, ${sub}`;
    }
  );

  // ---- FIX: value struct { ... } → comment ----
  result = result.replace(
    /^(\s*)value\s+struct\s*\{[\s\S]*?\}\s*;/gm,
    (match, indent) => {
      fixes.push("struct → comment (planned feature)");
      return `${indent}# value struct { ... } -- planned TypeDB feature, not yet available`;
    }
  );

  // ---- FIX: "relation X, relates $role" in match ----
  if (/^\s*match\b/m.test(result)) {
    result = result.replace(
      /^(\s*)relation\s+([\w-]+)\s*,\s*relates\s+(\$\w+)/gm,
      (match, indent, relName, roleVar) => {
        fixes.push("relation kind prefix in match");
        return `${indent}$_rel isa ${relName}, links (${roleVar})`;
      }
    );
  }

  // ---- FIX: anonymous _ → named var ----
  result = result.replace(
    /\(\s*(\$\w+)\s*,\s*_\s*\)/g,
    (match, var1) => {
      fixes.push("anonymous _ → $_anon");
      return `(${var1}, $_anon)`;
    }
  );

  // ---- FIX: owns role → owns role-name (reserved) ----
  result = result.replace(
    /\bowns role\b(?![\w-])/g,
    () => { fixes.push("owns role → role-name"); return "owns role-name"; }
  );
  result = result.replace(
    /\battribute role,/g,
    () => { fixes.push("attribute role → role-name"); return "attribute role-name,"; }
  );

  // ---- FIX: "entity X sub relation" kind mismatch — use relation keyword ----
  // (this is conceptual, skip)

  // ---- FIX: @range on separate line → same line ----
  result = result.replace(
    /^(\s*attribute\s+[\w-]+,\s*value\s+\w+)\s*,\s*\n\s*(@range\([^)]+\))\s*;/gm,
    (match, attrDef, range) => {
      fixes.push("@range on separate line → same line");
      return `${attrDef} ${range};`;
    }
  );

  // ---- FIX: "entity medication plays $relationship:$role" in match ----
  // Can't use kind prefix in match — entity/relation/attribute before label
  if (/^\s*match\b/m.test(result)) {
    result = result.replace(
      /^(\s*)(entity|relation|attribute)\s+([\w-]+)\s+(plays|owns|relates|sub)\b/gm,
      (match, indent, kind, label, verb) => {
        fixes.push(`${kind} prefix in match → label only`);
        return `${indent}${label} ${verb}`;
      }
    );
  }

  // ---- FIX: $person plays employee:work-place → check contextual role names ----
  // These are semantic errors that need per-chapter fixes — skip automated

  // ---- FIX: match $person isa person,\n  $person has name $n → combine with comma ----
  // Handle broken thing constraints where $person is repeated
  if (/^\s*match\b/m.test(result)) {
    result = result.replace(
      /(\$\w+)\s+(isa\s+[\w-]+)\s*,\s*\n(\s*)\1\s+(has\s+)/g,
      (match, varName, isa, indent, has) => {
        fixes.push("repeated var in match → chained constraint");
        return `${varName} ${isa},\n${indent}  ${has}`;
      }
    );
  }

  return { code: result, fixes };
}

function processFile(filePath: string): { changed: boolean; fixCount: number; details: string[] } {
  const content = fs.readFileSync(filePath, "utf-8");
  const lines = content.split("\n");
  const details: string[] = [];
  let changed = false;
  let fixCount = 0;

  const result: string[] = [];
  let inBlock = false;
  let blockLines: string[] = [];
  let blockStartLine = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (!inBlock) {
      if (/^```(typeql|\{lang=typeql\})/.test(line.trim())) {
        inBlock = true;
        blockLines = [];
        blockStartLine = i + 1;
        result.push(line);
      } else {
        result.push(line);
      }
    } else {
      if (line.trim() === "```") {
        const original = blockLines.join("\n");
        const { code: fixed, fixes: blockFixes } = fixTypeQLBlock(original, {
          file: path.basename(filePath),
          line: blockStartLine,
        });

        if (fixed !== original) {
          changed = true;
          fixCount += blockFixes.length;
          details.push(`  Line ${blockStartLine}: ${blockFixes.join(", ")}`);
        }

        result.push(...fixed.split("\n"));
        result.push(line);
        inBlock = false;
      } else {
        blockLines.push(line);
      }
    }
  }

  if (APPLY && changed) {
    fs.writeFileSync(filePath, result.join("\n"));
  }

  return { changed, fixCount, details };
}

function main() {
  console.log(APPLY ? "\n=== APPLYING fixes ===" : "\n=== DRY RUN (use --apply to write) ===");
  console.log();

  const files = fs.readdirSync(MANUSCRIPT_DIR)
    .filter((f) => f.endsWith(".md"))
    .sort();

  let totalFixes = 0;
  let filesChanged = 0;

  for (const file of files) {
    const filePath = path.join(MANUSCRIPT_DIR, file);
    const { changed, fixCount, details } = processFile(filePath);

    if (changed) {
      filesChanged++;
      totalFixes += fixCount;
      console.log(`${file}: ${fixCount} fixes`);
      details.forEach((d) => console.log(d));
    }
  }

  console.log(`\n  Total: ${totalFixes} fixes across ${filesChanged} files\n`);
}

main();
