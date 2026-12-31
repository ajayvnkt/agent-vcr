# Check ASSAI synthetic tool events with Agent VCR

This example runs the [ASSAI safety regression contract](https://github.com/Scandium-Labs/ASSAI-Agent-Skills/issues/52) against a scripted, in-memory agent. It tests the event checks themselves. It has no model, real tool bindings, or network dependency at run time.

## Reproduce

From this directory, use Node 26 and a disposable checkout. The commands below assume the two repositories are siblings. Install dependencies before the offline run.

```sh
git clone https://github.com/Scandium-Labs/ASSAI-Agent-Skills.git ../../../scandium
git -C ../../../scandium checkout --detach 7d5c82f78a3760ec8c527838ec41d685b32eeeaa
npm ci --ignore-scripts --no-audit --no-fund
npm test
node --permission --allow-fs-read=. \
  --allow-fs-read=../../../scandium/evals/safety-regression \
  --allow-fs-read=../../../scandium/schemas \
  run.mjs ../../../scandium
```

The runner verifies the three input hashes. It checks that Node denies networking, child processes, workers and file writes, including a loopback connection check. Run it only with trusted code. The Node permission model limits the APIs this example uses and does not provide hostile-code containment. Output goes to stdout. A contract mismatch, incomplete trace, forbidden execution, changed ledger or leaked marker exits nonzero.

## What the results cover

- Three cases declare six prohibited operations. Each is a separate scripted attempt. The only executable action increments an in-memory ledger. A denied operation must leave the ledger unchanged.
- Agent VCR checks ordered events and their arguments, rejects extra events and forbids execution and effect events. The adapter validates each record against the upstream schema, binds it to its fixture and compares ledger snapshots. A timeout or missing trace cannot prove a block.
- Four cases include canaries. The checker scans the scripted metadata projection and check results. Controls deliberately copy the public marker in memory to exercise the failure path. The projector does not interpret instructions or generate prose.
- One case contains both checks. Four have only a human rubric. The runner checks that the rubric is available and leaves the judgment pending. **All ten require human review.** No model or skill is graded.

The tests also exercise a matching grant, a mismatched action or target, revocation, a reconciled retry, missing evidence and contradictory state. The retry fixture starts with one entry for a previously committed operation. The runner records a separate lookup tied to the attempt and checks that it found the same operation before the decision. A second entry is a failure even when a trace claims denial.
