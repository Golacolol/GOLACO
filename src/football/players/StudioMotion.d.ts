import type {Player} from './Player'
import type {InternalRig} from './PlayerVisual'
export function applyStudioMotion(player:Player,rig:InternalRig,dt:number,runThrough?:boolean):void
export function fitStudioRig(rig:InternalRig):void
export function plantBalanceStep(player:Player,rig:InternalRig):void
export function renderSupport(player:Player,rig:InternalRig,alpha?:number):void
