# TypeQL Code Sample Validation Report

## Summary

| Metric | Count |
|--------|-------|
| Total code blocks extracted | 269 |
| Passed | 229 (85%) |
| Failed | 29 (11%) |
| Skipped (intentional/illustrative) | 11 (4%) |
| Pass rate (excl. skips) | 89% |

Validated against: **TypeDB 3.x** (latest Docker image)
Test method: HTTP API one-shot queries on port 8000

## Chapter Results

| Chapter | Pass | Fail | Skip | Status |
|---------|------|------|------|--------|
| ch00 Russell's Paradox | 3 | 0 | 1 | PASS |
| ch01 TypeDB vs World | 9 | 0 | 0 | PASS |
| ch02 Agents Need Ontologies | 18 | 8 | 0 | 69% |
| ch03 TypeDB Internals | 24 | 2 | 1 | 89% |
| ch04 TypeDB Edge Rust | 2 | 2 | 0 | 50% |
| ch05 Installation | 5 | 0 | 0 | PASS |
| ch06 PERA Model | 12 | 3 | 0 | 80% |
| ch07 TypeQL Deep Dive | 44 | 3 | 0 | 94% |
| ch08 Dependent Types | 11 | 7 | 0 | 61% |
| ch09 Open/Closed World | 9 | 0 | 4 | PASS |
| ch10 Knowledge Graphs | 6 | 1 | 0 | 86% |
| ch11 OWL Ontology | 8 | 0 | 0 | PASS |
| ch12 Beyond OWL | 4 | 1 | 1 | 67% |
| ch13 Hypergraphs | 17 | 1 | 0 | 94% |
| ch14 Metagraphs | 12 | 0 | 0 | PASS |
| ch15 AI Memory | 9 | 0 | 0 | PASS |
| ch16 Semantic Spacetime | 16 | 0 | 0 | PASS |
| ch17 Promise Graphs | 18 | 1 | 0 | 95% |
| ch18 What Comes Next | 2 | 0 | 4 | PASS |

## Fixes Applied to Manuscript

### Systematic TypeDB 3.x Syntax Updates
- **fetch syntax**: `fetch $var;` / `fetch $var: [attrs];` -> `fetch { $var.attr }` or `select $var`
- **delete syntax**: `delete $x isa type;` -> `delete $x;`
- **reduce/group syntax**: `reduce count;` -> `reduce $count = count;`, `group $x; reduce count;` -> `reduce $count = count groupby $x;`
- **get -> select**: `get $x;` -> `select $x;`
- **plays syntax**: `plays role` -> `plays relation:role` (explicit relation prefix)
- **@abstract placement**: `entity X sub Y @abstract` -> `entity X @abstract sub Y`
- **return first literal**: `return first true;` -> `let $result = true; return first $result;`
- **anonymous variables**: `$_var` -> `$var` (underscore prefix not supported)
- **inline relation**: `sends($a, $b)` -> `$r isa sends, links (sender: $a, recipient: $b)`
- **owns in match**: `$x owns attr $v` -> `$x has attr $v`
- **type introspection**: `$t isa! relation` -> `$t sub relation` for type hierarchy queries
- **struct types**: Commented out (planned TypeDB feature, not yet available)

### Skipped Blocks (Intentional)
- **ch09**: 4 blocks demonstrating type validation errors (DVL15, CNT9) — working as intended
- **ch00, ch12, ch18**: Illustrative fragments or hypothetical future syntax

## Remaining Failures (29)

### By Error Category
| Error | Count | Description |
|-------|-------|-------------|
| TQL0 | 10 | Syntax issues in complex function definitions or expression variables |
| INF2 | 5 | Missing type labels in setup (cascading from schema blocks) |
| REP1 | 4 | Variable declared as both attribute and value types |
| FIN4 | 3 | Function return type inference mismatch |
| SVL2/SVL42/SVL7 | 3 | Schema validation: name conflicts, inherited capability redeclaration |
| INF11 | 2 | Type inference failures in complex queries |
| Other | 2 | DEX11, CNT5 |

### Root Causes
1. **Expression variables** (`?var = expr`): TypeDB 3.x may not support `?` expression variables used in some chapters
2. **Function return type inference** (FIN4): Complex functions with entity-typed returns where TypeDB infers different types
3. **Setup/chapter type conflicts**: Some chapters define types that conflict with setup file definitions
4. **Variable type ambiguity**: TypeDB 3.x strictly separates attribute instances from values — some patterns need restructuring

## How to Run

```bash
cd materials/code

# Start TypeDB
docker compose up -d --wait

# Run all samples
npx tsx run-samples.ts

# Run specific chapter
npx tsx run-samples.ts --chapter ch07 --verbose

# Dry run (parse check only)
npx tsx run-samples.ts --dry-run

# Stop TypeDB
docker compose down -v
```
