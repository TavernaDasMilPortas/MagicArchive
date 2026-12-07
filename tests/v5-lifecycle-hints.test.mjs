import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyPath} from '../packages/project-kit/foundation/sampling.mjs';
test('legacy and temporary source names are review hints, not proof of exclusion',()=>{
 for(const path of ['Assets/Game/Lixeira/Scripts/Old.cs','src/legacy/Api.ts','.temp_heal.cs','temp_head.cs']){
  const c=classifyPath(path);assert.equal(c.classification,'unknown');assert(c.evidence.some(e=>e.requiresReview));assert.equal(c.authorshipVerified,false);
 }
 assert.equal(classifyPath('Assets/Game/Combat/Player.cs').classification,'authored_candidate');
});
