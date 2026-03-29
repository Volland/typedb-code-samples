# TypeQL Code Samples

**Companion code for [TypeDB for Edge AI Agents](https://leanpub.com/typedbforedgeaiagents)**

> 269 validated TypeQL code samples from the book, organized by chapter, runnable against TypeDB 3.x.

---

## About the Book

[**TypeDB for Edge AI Agents**](https://leanpub.com/typedbforedgeaiagents) explores how TypeDB's type-theoretic foundation transforms how AI agents reason at the edge. Covering dependent types, hypergraphs, metagraphs, semantic spacetime, and promise theory -- all grounded in practical TypeQL.

**[Buy the book on Leanpub](https://leanpub.com/typedbforedgeaiagents)** to get the full narrative, diagrams, and deep explanations behind every code sample in this repository.

---

## What's Here

Every TypeQL code block from the book's 19 chapters, extracted, validated, and runnable:

| Chapter | Topic | Samples |
|---------|-------|---------|
| ch00 | Russell's Paradox | 4 |
| ch01 | TypeDB vs the World | 9 |
| ch02 | Why Agents Need Ontologies | 26 |
| ch03 | TypeDB Internals | 27 |
| ch04 | TypeDB at the Edge (Rust) | 4 |
| ch05 | Installation & Getting Started | 5 |
| ch06 | The PERA Model | 15 |
| ch07 | TypeQL Deep Dive | 47 |
| ch08 | Dependent Types | 18 |
| ch09 | Open/Closed World | 13 |
| ch10 | Knowledge Graphs | 7 |
| ch11 | OWL Ontology Modeling | 8 |
| ch12 | Beyond OWL | 6 |
| ch13 | Hypergraphs | 18 |
| ch14 | Metagraphs | 12 |
| ch15 | AI Agent Memory | 9 |
| ch16 | Semantic Spacetime | 16 |
| ch17 | Promise Graphs | 19 |
| ch18 | What Comes Next | 6 |

## File Organization

```
ch07-typeql-deep-dive/                  # One directory per chapter
  _setup.tql                            # Prerequisite schema (auto-loaded)
  ch07-typeql-deep-dive_01_schema.tql   # Block 1: schema definition
  ch07-typeql-deep-dive_02_insert.tql   # Block 2: data insertion
  ch07-typeql-deep-dive_03_query.tql    # Block 3: query
  ...
manifest.json                           # Index of all blocks with metadata
docker-compose.yml                      # TypeDB 3.x server
run-samples.ts                          # Test runner
```

Each `.tql` file has a header with source location:

```
# Source: manuscript/07-typeql-deep-dive.md:186
# Chapter: TypeQL Deep Dive
# Block: 1 | Type: schema
```

## Quick Start

```bash
# 1. Start TypeDB
docker compose up -d --wait

# 2. Run all samples
npx tsx run-samples.ts

# 3. Run a specific chapter
npx tsx run-samples.ts --chapter ch07

# 4. Verbose mode
npx tsx run-samples.ts --chapter ch05 --verbose

# 5. Parse check only (no server needed)
npx tsx run-samples.ts --dry-run

# 6. Stop TypeDB
docker compose down -v
```

## Validation Results

**229/269 pass (85%)** | 11 skipped (intentional error demos) | 29 edge-case failures

See [VALIDATION-REPORT.md](VALIDATION-REPORT.md) for detailed results per chapter.

## manifest.json

Programmatic access to all samples:

```json
{
  "totalBlocks": 269,
  "chapters": {
    "ch07-typeql-deep-dive": {
      "title": "TypeQL Deep Dive and Programmable TypeDB",
      "blocks": [
        { "filename": "ch07_01_schema.tql", "type": "schema", "lineNumber": 19 }
      ]
    }
  }
}
```

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `TYPEDB_HTTP` | `http://localhost:8000` | TypeDB HTTP API |
| `TYPEDB_USER` | `admin` | Auth username |
| `TYPEDB_PASS` | `password` | Auth password |

## License

Code samples are provided as companion material for [TypeDB for Edge AI Agents](https://leanpub.com/typedbforedgeaiagents).

**[Get the book](https://leanpub.com/typedbforedgeaiagents)** for the full context, explanations, and theory behind each example.
