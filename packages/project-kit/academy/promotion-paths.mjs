import {identifier,hashValue} from '../../domain/missions.mjs';
import {assertShape,fail} from '../../domain/commands.mjs';
export function promotionPaths(kind,entityId){
 const id=identifier(entityId);
 if(kind==='skill')return ['.agents/skills/'+id+'/SKILL.md'];
 if(kind==='workflow')return ['.agents/workflows/'+id+'.md'];
 if(kind==='agent')return ['docs/magicarchive/agents/'+id+'.json','docs/magicarchive/agents/'+id+'.md'];
 fail('POLICY_DENIED','Rules and decrees require separate R4 security policy',403);
}
export function promotionBundle(kind,entityId,files,{content=false}={}){
 const paths=promotionPaths(kind,entityId);
 if(!Array.isArray(files)||files.length!==paths.length)fail('INVALID_INPUT','Complete exact promotion bundle required');
 const out=files.map(f=>{
  assertShape(f,['path','sha256','baselineSha256',...(content?['content']:[])]);
  if(!paths.includes(f.path))fail('SCOPE_DENIED','Artifact outside exact entity path',403);
  return {path:f.path,sha256:hashValue(f.sha256),baselineSha256:hashValue(f.baselineSha256),...(content?{content:f.content}:{})};
 }).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 if(new Set(out.map(f=>f.path)).size!==paths.length)fail('INVALID_INPUT','Duplicate bundle path');
 return out;
}
