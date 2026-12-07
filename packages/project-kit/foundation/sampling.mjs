// Round-robin selection prevents a single large module consuming all observations.
export function fairOrder(files, groupFor, rankFor=()=>0) {
 const ranks=new Map();
 for(const file of files){const rank=rankFor(file);if(!ranks.has(rank))ranks.set(rank,new Map());const groups=ranks.get(rank);const key=groupFor(file);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(file);}
 const out=[];
 for(const [,groups]of [...ranks].sort((a,b)=>a[0]-b[0])){
  const queues=[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([,v])=>v.sort());
  for(let i=0;queues.some(q=>q.length>i);i++)for(const q of queues)if(i<q.length)out.push(q[i]);
 }
 return out;
}
export function classifyPath(path, externalRoots=[]) {
 const evidence=[];
 // Names alone are weak signals: Unity may compile scripts in a folder named Lixeira.
 if(/(?:^|\/)(?:legacy|deprecated|obsolete|archive|archived|discarded|trash|lixeira|obsoleto|descontinuado)(?:\/|$)/i.test(path))evidence.push({kind:'legacy_path_hint',path,requiresReview:true});
 if(/(?:^|\/)(?:tmp|temp|scratch)(?:\/|$)|(?:^|\/)(?:\.?(?:tmp|temp)[_-]|\.temp[_-]|fix_target\.)/i.test(path))evidence.push({kind:'temporary_path_hint',path,requiresReview:true});
 const external=externalRoots.find(root=>path.startsWith(root+'/'));
 if(external)evidence.push({kind:'nested_package_license',path:external});
 if(/(?:^|\/)(?:vendor|vendors|thirdparty|external|plugins)(?:\/|$)/i.test(path))evidence.push({kind:'path_hint',path});
 const classification=/\.(generated|g)\.[^.]+$/i.test(path)?'generated':/(?:^|\/)(?:samples?|examples?|demos?)(?:\/|$)/i.test(path)?'example':/\.(test|spec)\.|(?:^|\/)tests?\//i.test(path)?'test':/\.(md|rst|txt)$/i.test(path)?'documentation':external?'external_dependency':evidence.length?'unknown':'authored_candidate';
 return {classification,confidence:classification==='external_dependency'?'corroborated_metadata':'heuristic',evidence,authorshipVerified:false};
}
export const sampleRank = c => ({authored_candidate:0,unknown:1,test:2,documentation:3,external_dependency:4,example:5,generated:6}[c.classification]??1);
