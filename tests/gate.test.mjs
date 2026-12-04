import assert from 'node:assert/strict';
import {test} from 'node:test';
import {applyCommand, emptyTree, openTree, review} from '../public/model.js';

test('a fit conclusion based on an older angle cannot overwrite the trunk', () => {
  let data = emptyTree('Synthetic gate example');
  let seq = 0;
  const open = () => openTree(data);
  const run = command => {
    data = applyCommand(data, command, {
      uuid: () => 'demo-' + (++seq),
      now: () => new Date(1700000000000 + seq * 1000).toISOString(),
    });
    return open();
  };
  const branch = (view, title) => Object.values(run({
    type: 'branch', view, title, scope: 'same',
  }).state.areas).filter(a => a.kind === 'branch').at(-1);
  run({type:'topic', title:'Gate geometry'});
  const owner = branch('trunk', 'Initial fit check');
  run({type:'propose', view:owner.id, scope:'topic', kind:'decision', text:'Use the gate fit checked at 90 degrees.'});
  const claim = Object.keys(open().state.branches[owner.branchId].claims)[0];
  const status = view => review(open(), view, claim);
  const assess = (view, reason) => run({type:'assess', view, claim, revision:status(view).proposal.id, outcome:'pass', reason});
  const revise = (view, text) => run({type:'revise', view, claim, revision:status(view).proposal.id, text});
  const accept = (view, p=status(view).preview) => run({
    type:'accept', view, claim, expectedAccepted:p.current, fingerprint:p.fingerprint, reason:'Human accepts the reviewed revision.',
  });
  assess(owner.id,'Fit assessed at 90 degrees.');
  accept(owner.id);
  const old = branch(owner.id, 'Alternative based on 90 degrees');
  revise(old.id, 'Use the narrower gate checked at 90 degrees.');
  assess(old.id,'Reviewed while the tip assumption was 90 degrees.');
  const cached = status(old.id).preview;
  assert.equal(cached.ok, true);
  revise(owner.id, 'Use the revised gate checked at 77.5 degrees.');
  assess(owner.id,'A new measurement put the tip at 77.5 degrees.');
  accept(owner.id);
  assert.throws(() => accept(old.id,cached),/review changed/i);
  const flagged = status(old.id);
  assert.equal(flagged.preview.ok,false);
  assert.deepEqual(flagged.preview.conflicts,[claim]);
  const accepted = flagged.accepted;
  assert.match(accepted.text,/77\.5/);
  assert.match(flagged.baseline.text,/90/);
  assert.throws(() => accept(old.id),/reconcile|concurrent/i);
  run({type:'reconcile', view:old.id, claim, choice:'keep-branch', reason:'Keep the alternate geometry as a proposal only.',
    expectedAccepted:flagged.preview.current, fingerprint:flagged.preview.fingerprint});
  assert.equal(status(old.id).assessment,null);
  assert.deepEqual(status(old.id).accepted,accepted);
  assert.throws(() => accept(old.id),/assess/i);
  revise(old.id,'Use the alternative gate after checking fit at 77.5 degrees.');
  assess(old.id,'Synthetic follow-up fit check used the 77.5-degree measurement.');
  accept(old.id);
  assert.match(status(old.id).accepted.text,/alternative.*77\.5/);
  assert.ok(open().state.branches.trunk.claims[claim].revisions.some(r=>/90/.test(r.text)));
});
