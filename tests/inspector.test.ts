import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspect,routes,serve} from '../inspector.ts';
import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('rejects remote paths',()=>{assert.throws(()=>routes(['//elsewhere.test']));assert.throws(()=>routes(['https://elsewhere.test']));assert.deepEqual(routes(['/','/']),['/']);});
test('local server rejects escaping directory index',async()=>{
  const tmp=await mkdtemp(join(tmpdir(),'a11y-test-'));
  try{const root=join(tmp,'site');await mkdir(root);await mkdir(join(root,'sub'));await writeFile(join(tmp,'outside.html'),'secret fixture');await symlink(join(tmp,'outside.html'),join(root,'sub','index.html'));
    const {server,origin}=await serve(root);
    try{assert.equal((await fetch(origin+'/sub/')).status,403);}finally{await new Promise<void>(ok=>server.close(()=>ok()));}
  }finally{await rm(tmp,{recursive:true,force:true});}
});
test('clean fixture has no automated findings',async()=>{
  const r=await inspect('fixtures/clean',['/']);assert.equal(r.failed,false);assert.equal(r.results.length,2);
});
test('broken fixture produces actionable violations and overflow',async()=>{
  const r=await inspect('fixtures/broken',['/']);assert.equal(r.failed,true);
  assert(r.results.some(x=>x.violations.some(v=>v.id==='label'||v.id==='button-name')));
  assert(r.results.some(x=>x.viewport==='mobile'&&x.overflow));
});
