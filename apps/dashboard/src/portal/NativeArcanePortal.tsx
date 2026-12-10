import React from 'react';
import {ArcaneShell} from '../ui/ArcaneShell';
import '../ui/arcane.css';
import type {PortalTransport} from '../transport/index.ts';
export interface NativeArcanePortalProps {baseUrl?:string;token?:string;projectId?:string;transport?:PortalTransport;onLegacy?:(page:string)=>void}
export const NativeArcanePortal:React.FC<NativeArcanePortalProps>=props=><ArcaneShell {...props}/>;
