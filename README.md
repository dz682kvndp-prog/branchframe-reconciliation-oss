# Branchframe: Reconciliation

Branchframe is a visual workbench for human–AI collaboration. This small, local example shows its decision rules without requiring a browser, a hosted account, or an AI model.

A branch can explore a different conclusion without changing the accepted decision on the trunk. In the sample, a gate is assessed at 90°. A branch proposes an alternative, but the trunk then accepts a revised design after a 77.5° measurement. The branch’s earlier proposal stays visible. Its old acceptance preview is rejected, the current preview reports a conflict, and keeping the proposal for more work requires a fresh assessment before explicit acceptance.

## Run it

Use Node.js 22.13 or newer. There are no packages to install, API keys to supply, or network services to start.

```sh
node --test --test-reporter=spec tests/gate.test.mjs
node --test tests/*.test.mjs
```

Open `tests/gate.test.mjs` for the full example. It calls Branchframe’s existing model and checks the accepted claim before and after reconciliation. The gate measurements and assessment outcomes in the test are synthetic inputs; the program does not evaluate CAD geometry or measure an angle.

## What’s included

- The model and its local governance modules, copied unchanged from a Branchframe Alpha 0.3.0 review snapshot.
- The snapshot’s model tests and its baseline hashes, plus a new gate example.
- No hosted app, account data, actual project trees, provider integration, or repository history.

The conflict shown here is between revisions of the **same recorded claim**. The engine does not automatically infer that unrelated claims with contradictory wording refer to the same decision. A passing test does not verify the hosted UI, cross-account isolation, or an uncoached human workflow. Making the reason behind an accepted decision easier to find remains open.

## License

MIT. See [LICENSE](LICENSE). This license applies to the contents of this extract, not to other Branchframe materials. This snapshot is not the newer hosted Alpha 0.3.1 build.
