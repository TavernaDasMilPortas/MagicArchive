import {normalizeSafeRelPath} from '../safe-path.mjs';
// Select only from the already inventoried source universe, never from arbitrary disk globs.
export function expandSplitParts(source,parts){
 if(!Array.isArray(parts)||parts.length<2||parts.length>64)throw Error('Split requires 2–64 parts');
 const universe=new Set(source.files??[]),assigned=new Set();
 const result=parts.map(part=>{
  const rootPath=normalizeSafeRelPath(part.rootPath);
  const selectors=(part.pathPrefixes??[]).map(normalizeSafeRelPath);
  if(selectors.length>64)throw Error('Too many split path prefixes');
  const explicit=(part.files??[]).map(normalizeSafeRelPath);
  if(new Set(explicit).size!==explicit.length)throw Error('Duplicate split source file');
  const files=new Set(explicit);
  for(const p of selectors){const matches=[...universe].filter(f=>f===p||f.startsWith(p+'/'));if(!matches.length)throw Error('Split prefix matches no inventoried file: '+p);for(const f of matches)files.add(f);}
  if(!files.size)throw Error('Split part has no inventoried files: '+part.systemId);
  for(const f of files){if(!universe.has(f)||assigned.has(f))throw Error('Split must partition every observed source file exactly once: '+f);assigned.add(f);}
  return {...part,rootPath,files:[...files].sort()};
 });
 if(assigned.size!==universe.size)throw Error('Split must partition every observed source file exactly once; unassigned='+[...universe].filter(f=>!assigned.has(f)).slice(0,8).join(', '));
 return result;
}
