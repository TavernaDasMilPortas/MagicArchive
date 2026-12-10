import React from 'react';
import {createRoot} from 'react-dom/client';
import {NativeArcanePortal} from './NativeArcanePortal';
function boot(){const el=document.getElementById('ma-mount')??document.body;createRoot(el).render(React.createElement(NativeArcanePortal));}
if(typeof document!=='undefined'){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();}
