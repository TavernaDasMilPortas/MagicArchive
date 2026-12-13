import {readFileSync} from 'node:fs';
import {compareRuns} from '../packages/project-kit/delegation/benchmark.mjs';
const input=JSON.parse(readFileSync(process.argv[2],'utf8'));
console.log(JSON.stringify(compareRuns(input),null,2));
