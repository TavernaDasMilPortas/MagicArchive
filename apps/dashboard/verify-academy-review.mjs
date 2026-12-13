import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const {outputFiles}=await build({
 entryPoints:[fileURLToPath(new URL('./src/ui/AcademyReview.tsx',import.meta.url))],
 bundle:true,platform:'node',format:'cjs',external:['react','react/*'],write:false
});
const mod={exports:{}};
new Function('module','require',outputFiles[0].text)(mod,createRequire(import.meta.url));
function render(gate){
 return renderToStaticMarkup(createElement(mod.exports.AcademyReview,{
  gate,missions:[{id:'m',title:'Projeto atual',state:'planned'},{id:'q',title:'Missão encerrada',state:'archived'}],
  canAct:true,send(){throw Error('Rendering must not submit')}
 }));
}
test('shows only the next review step without structured input or presumed outcomes',()=>{
 const state='static_reviewed_behavior_blocked';
 assert.match(render({state:'review_pending'}),/Concluir revisão/);
 const start=render({state});
 assert.match(start,/Projeto atual/);assert.doesNotMatch(start,/Missão encerrada/);
 const plan=render({state,preparedVariants:{baseline:{},candidate:{}}});
 assert.match(plan,/Cenário 2/);assert.doesNotMatch(plan,/Preparar duas cópias/);
 const observation=render({state:'behavior_preregistered',caseIds:['a','b']});
 assert.equal(observation.match(/Sem avaliação/g)?.length,4);
 assert.doesNotMatch(observation,/Liberar para instalação/);
 assert.match(render({state:'behavior_recorded',receiptHash:'abc'}),/Liberar para instalação/);
 assert.doesNotMatch(render({state:'rejected'}),/<button/);
});
