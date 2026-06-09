# SkillFlow Workbench v0.3 PM Orchestration Design

## Summary

SkillFlow Workbench v0.3 upgrades the current Change pipeline MVP into a PM-led delivery command center. The first implementation should let a product manager select a version, Change, or product goal, generate a cross-role task chain, execute each node through existing Claude Code skills, and require explicit human confirmation between stages.

The design keeps the product direction broad enough for three long-term capabilities:

- PM command center for directing BA, architecture, development, testing, and review work.
- Digital worker foundation for configuring PM, BA, Architect, Dev, and Tester roles.
- Product line package foundation for sharing ht-cloudn skills, standards, templates, and adaptation rules across future projects.

v0.3 should implement the PM command center first, while exposing enough configuration shape for digital workers and product line packages to evolve later.

## Goals

- Let PM users direct delivery work without manually choosing every individual CC command.
- Reuse the existing ht-cloudn command skills: `/ht-pm`, `/ht-ba`, `/ht-arch`, `/ht-dev`, `/ht-tester`.
- Generate task chains from local Change artifact state under `specs/changes/CHG-*`.
- Execute one node at a time, then pause for review and approval.
- Keep Git safety boundaries: no automatic push, PR creation, merge, or unreviewed commit.
- Start product line skill reuse by reading and showing CloudN package assets.

## Non-Goals

- Do not build a fully autonomous unattended delivery engine in v0.3.
- Do not introduce a database.
- Do not automatically apply product line skill optimizations to project configuration.
- Do not replace existing single-task execution; task chain execution should build on it.
- Do not implement complex multi-user queue scheduling in the first release.

## Product Model

### PM Command Center

The PM command center is the primary user-facing capability in v0.3. A PM starts from a version, Change, or temporary product goal and asks the workbench to advance delivery. The workbench scans current artifacts and generates a task chain covering missing or stale PM, BA, architecture, development, testing, and review work.

### Digital Worker Foundation

Digital workers represent role-bound execution profiles. v0.3 should ship default workers:

- PM Worker: intake, plan, status, review.
- BA Worker: use cases, acceptance criteria, supplementary specs.
- Architect Worker: design, constraints, checklist.
- Dev Worker: implementation work and implementation summary.
- Tester Worker: test cases, regression report, test design.

Each worker maps to task types, commands, expected inputs, expected outputs, and approval rules.

### Product Line Package Foundation

A product line package combines shared role skills, architecture standards, product specs, templates, and adaptation rules. The initial CloudN package should be inferred from ht-cloudn conventions:

- `.claude/commands`
- `docs/architecture`
- `docs/ai-workflow`
- `specs/product`
- `specs/changes`

v0.3 should read and display these assets, then leave optimization application for a later release.

## User Experience

### Navigation

Keep the existing main navigation, but add or evolve these areas:

- Version Management: add "PM command advance" on a version to generate plans for unfinished Changes.
- Pipeline: add "PM command advance" on a Change detail page.
- Task Execution: evolve into task chain execution when launched from orchestration.
- Digital Workers: add a lightweight module showing default workers, commands, current capability, and history.
- Product Line Assets: add a lightweight module showing shared skills, standards, templates, and scan results.
- Logs: add filters by worker, Change, version, and orchestration plan.

### PM Command Flow

1. PM selects a target:
   - Single Change.
   - Version with unfinished Changes.
   - Temporary product goal that can become a Change draft.
2. Workbench scans local artifacts and Git state.
3. Workbench generates an orchestration plan.
4. PM reviews the plan:
   - Nodes.
   - Assigned digital workers.
   - Commands.
   - Inputs and expected outputs.
   - Risks and missing artifacts.
5. PM may remove nodes, reorder nodes, or add instructions.
6. PM starts execution.
7. Workbench executes one node.
8. Workbench displays outputs, logs, artifact changes, Git Diff, and risks.
9. PM confirms before continuing to the next node.
10. Workbench summarizes the run at the end.

### Automation Boundary

v0.3 uses controlled automation:

- BA, architecture, development, and testing nodes may be executed by the workbench.
- Every node pauses after completion.
- The next node cannot run until a user confirms.
- Development, testing, review, and commit-related decisions must show Diff and risk context.
- No push, PR, merge, or unreviewed commit is automatic.

## Data Model

### DigitalWorker

```json
{
  "id": "ba",
  "name": "BA 数字员工",
  "role": "BA",
  "taskTypes": ["BA_DESIGN"],
  "commands": ["/ht-ba"],
  "requiredInputs": ["vision.md", "requirement-meta.yml"],
  "expectedOutputs": ["use-cases.md", "acceptance-criteria.md", "supplementary-spec.md"],
  "requiresApproval": true
}
```

### ProductLinePackage

```json
{
  "id": "cloudn-hotel",
  "name": "CloudN 酒店产品线",
  "sharedSkillsDir": ".claude/commands",
  "standards": ["docs/architecture", "specs/product"],
  "templates": ["specs/changes/_template"],
  "adaptationRules": []
}
```

### OrchestrationPlan

```json
{
  "id": "ORCH-20260609-001",
  "targetType": "change",
  "targetId": "CHG-202606-SUPPLIER-MGMT",
  "goal": "推进到开发完成",
  "status": "draft",
  "nodes": [
    {
      "id": "node-ba",
      "workerId": "ba",
      "taskType": "BA_DESIGN",
      "command": "/ht-ba",
      "status": "pending",
      "requiresApproval": true
    }
  ]
}
```

### OrchestrationRun

```json
{
  "planId": "ORCH-20260609-001",
  "currentNodeId": "node-ba",
  "events": [
    { "type": "started", "nodeId": "node-ba" },
    { "type": "completed", "nodeId": "node-ba" },
    { "type": "approval_requested", "nodeId": "node-ba" }
  ]
}
```

## Storage

Do not introduce a database in v0.3. Store generated plans and runs in workspace-local files:

- `.skillflow/orchestration/plans/*.json`
- `.skillflow/orchestration/runs/*.jsonl`

Audit logs should continue to use the existing audit service and include `planId`, `nodeId`, and `workerId` when available.

## Main Process Services

### workerService

- `listWorkers(config)`
- `getWorker(config, workerId)`

Default workers come from built-in configuration. Future versions may let administrators override them.

### productLineService

- `getProductLinePackage(config)`
- `inspectProjectFit(config)`

The first version reads configured directories and reports available commands, standards, templates, and missing expected assets.

### orchestrationService

- `buildPlan(config, target)`
- `getPlan(config, planId)`
- `savePlan(config, plan)`
- `runNode(config, planId, nodeId)`
- `approveNode(config, planId, nodeId)`
- `summarizeRun(config, planId)`

`runNode` should reuse existing prompt and Claude runner services. It should not bypass task execution safety.

## Plan Generation Rules

For a single Change target, generate nodes from artifact state:

- Missing `vision.md` or `requirement-meta.yml`: PM intake node.
- Missing `issue-plan.md` or `project-status.md`: PM plan node.
- Missing BA artifacts such as `use-cases.md`, `acceptance-criteria.md`, `ac.md`, or `supplementary-spec.md`: BA node.
- Missing architecture artifacts such as `architecture-design.md`, `architecture-constraints.md`, or checklist pass: Architect node.
- Missing `implementation-summary.md` or relevant implementation signal: Dev node.
- Missing test artifacts such as `test-cases.md` or `regression-report.md`: Tester node.
- Missing review artifacts such as `quality-gate-review.md` or `review-status.md`: PM review node.

For a version target, v0.3 generates one orchestration plan per unfinished Change. The version page should show the generated plan set as a batch, but execution and logging stay scoped to one Change at a time.

## Error Handling

- Missing artifacts become planned nodes, not system errors.
- Invalid target returns a user-facing message and no plan.
- Failed node execution sets node status to `failed` and stores stdout, stderr, prompt summary, and suggested recovery.
- Git conflicts pause the plan and mark the node `blocked`.
- Protected path hits pause the plan and require manual resolution.
- Invalid worker configuration prevents plan execution and asks an administrator to fix the worker.

## Safety

- Every node requires approval before the next node can run.
- Nodes that produce code or Git changes must show Git Diff before approval.
- Commit remains explicit and separate from task node execution.
- Push, PR creation, and merge remain out of scope.
- Product line package suggestions must not overwrite local project configuration automatically.

## Testing Strategy

- Plan generation tests using ht-cloudn-like Change fixtures.
- Worker mapping tests for PM, BA, Architect, Dev, and Tester default workers.
- Approval gate tests ensuring a pending approval blocks the next node.
- Failed execution tests ensuring failed nodes do not auto-advance.
- Product line package tests reading command, architecture, and product spec directories.
- UI tests for generating a plan from a Change, executing one node, showing logs, showing Diff, and enabling approval.
- Safety tests for protected paths, Git conflicts, and unreviewed Diff.

## v0.3 Delivery Scope

Build these first:

1. Default digital worker configuration.
2. PM command plan generation for a single Change.
3. Task chain execution UI.
4. One-node-at-a-time execution with explicit approval.
5. Product line asset read-only inspection.

Leave these for later:

- Fully autonomous multi-node runs.
- Cross-project skill optimization application.
- Multi-user scheduling queues.
- Product line package marketplace or versioning.
- Automatic PR creation or push.

## Implementation Notes

- The existing `changeService` stage model should be reused for plan generation where possible.
- The existing task execution page should become the execution surface for both single tasks and orchestration nodes.
- The existing audit log service should be extended rather than replaced.
- The admin UI should expose digital worker and product line package configuration as read-only or lightly editable in v0.3.
