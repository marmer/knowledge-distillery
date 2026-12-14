# Graph visual/browser checks

Limit each graph-specific check to two attempts: the initial check and one retry. Ordinary and other non-graph tests are unaffected.

After two failures, stop automatic retries. Classify the evidence as a reproducible product/UI error, known test/browser instability (only when supported), or unresolved. Report exact passed, failed and unrun coverage with evidence; ask before any further retry, threshold change, waiver or new agent, and wait for direction.

If the user has required a decision before dispatching any new agent after a concrete graph-test failure, show the first failure with its evidence and wait for that decision instead of dispatching another agent.

Count each user-directed further attempt once as a run on the subtask's current rung of the ladder. An accepted graph-test exception is not a security pass and does not waive applicable security, CSP or publication rules; follow the task-specific permissions.
