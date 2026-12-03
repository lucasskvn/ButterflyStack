---
name: statechart
description: >-
  Models stateful workflows, retries, parsers, async UI, and multi-step jobs as an explicit state/transition table and Mermaid stateDiagram-v2 to uncover impossible states and missing error edges before coding. Use when designing or debugging complex state machines.
license: MIT
metadata:
  version: "0.1.0"
  category: design
---

# Statechart

Make every valid state, event, guard, and failure transition explicit before writing stateful code (`[model-the-domain]`).

## When to Use / When Not to Use

- **Use when:**
  - Building or debugging auth flows, retries/backoff, background jobs, parsers, multi-step UI, or lock/lifecycle managers.
  - Suspecting race conditions, stuck states, or unhandled error transitions.
- **Do not use when:**
  - Writing stateless pure transforms or simple CRUD handlers.

## Non-Negotiable Rules

1. **Enumerate all states and events.** Every `(State, Event)` pair must either have an explicit transition or be explicitly marked invalid/no-op.
2. **Make impossible states unrepresentable (`[model-the-domain]`).** Replace overlapping boolean flags (`isLoading`, `isError`, `isDone`) with a discriminated union or explicit state enum/type.
3. **Cover failure, timeout, and cancellation edges.** Never model only the happy path.
4. **Verify transitions against real code.** Map each state/transition back to actual code paths or tests (`[verify-never-assume]`).

## Workflow

### Step 1: Inventory States, Events & Guards
List every state, trigger event, guard condition, and side effect from requirements or existing code.

### Step 2: Build Transition Table & Diagram
Write a `Current State | Event | Guard | Next State | Side Effect` table and render a Mermaid `stateDiagram-v2` diagram.

### Step 3: Stress-Test Edge Cases
Check for: re-entrancy / duplicate events, out-of-order async completion, partial failure rollback, and terminal cleanup.

## Verification / Done Criteria

- [ ] Every state, event, error edge, and terminal state is accounted for.
- [ ] Overlapping boolean flags are consolidated into an explicit state representation.
- [ ] Each critical transition has a planned or verified unit test case.
