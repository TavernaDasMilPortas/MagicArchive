import {createHash} from 'node:crypto';
export class CommandError extends Error {
 constructor(code,message,status=400,retryable=false){super(message);this.code=code;this.status=status;this.retryable=retryable;}
}
export const fail=(code,message,status=400,retryable=false)=>{throw new CommandError(code,message,status,retryable)};
export function assertShape(value,keys,required=keys){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)fail('INVALID_INPUT','Expected JSON object');
 if(Object.keys(value).some(k=>!keys.includes(k))||required.some(k=>!Object.hasOwn(value,k)))fail('INVALID_INPUT','Unexpected or missing fields');
 return value;
}
export function canonical(value,depth=0){
 if(depth>24)fail('INVALID_INPUT','JSON nesting limit exceeded');
 if(value===null||typeof value==='boolean'||typeof value==='string')return JSON.stringify(value);
 if(typeof value==='number'&&Number.isFinite(value))return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(v=>canonical(v,depth+1)).join(',')+']';
 if(value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype)return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k],depth+1)).join(',')+'}';
 fail('INVALID_INPUT','Invalid JSON value');
}
export const digest=value=>createHash('sha256').update(canonical(value)).digest('hex');
export function assertKey(key){if(typeof key!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(key))fail('INVALID_INPUT','Idempotency-Key required (1–128 safe characters)');return key;}
export function assertRevision(rev){if(!Number.isSafeInteger(rev)||rev<0)fail('INVALID_INPUT','expectedRevision must be a nonnegative integer');return rev;}
