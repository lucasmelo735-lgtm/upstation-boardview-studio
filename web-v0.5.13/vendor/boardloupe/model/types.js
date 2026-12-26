export const MODEL_SCHEMA = 'boardloupe/board@1';
export const SIDE_NONE = 0;
export const SIDE_TOP = 1;
export const SIDE_BOTTOM = 2;
export const SIDE_BOTH = 3;
export const MOUNT_UNKNOWN = 0;
export const MOUNT_SMD = 1;
export const MOUNT_TH = 2;
export const SHAPE_DEFAULT = 0;
export const SHAPE_CIRCLE = 1;
export const SHAPE_RECT = 2;
export const SHAPE_ROUNDRECT = 3;
export const SHAPE_OBLONG = 4;
export const PINKIND_PIN = 0;
export const PINKIND_TESTPOINT = 1;
export const PARTFLAG_MECHANICAL = 1;
export const NETFLAG_GROUND = 1;
export const NETFLAG_POWER = 2;
export const NETFLAG_NOCONNECT = 4;
export const NO_PROBE = -2147483648;
export function sideLabel(side) {
    switch(side){
        case SIDE_TOP:
            return 'Top';
        case SIDE_BOTTOM:
            return 'Bottom';
        case SIDE_BOTH:
            return 'Both';
        default:
            return 'Unknown';
    }
}
export function mountLabel(m) {
    return m === MOUNT_SMD ? 'SMD' : m === MOUNT_TH ? 'Through-hole' : 'Unknown';
}
export function unitLabel(u) {
    const base = u.unit === 'unknown' ? 'raw units' : u.unit;
    return u.assumed && u.unit !== 'unknown' ? `${base} (assumed)` : base;
}
export function modelTransferables(m) {
    const out = new Set();
    const add = (o)=>{
        for (const v of Object.values(o)){
            if (ArrayBuffer.isView(v) && v.buffer instanceof ArrayBuffer) out.add(v.buffer);
        }
    };
    add(m.parts);
    add(m.pins);
    add(m.nets);
    add(m.vias);
    add(m.traces);
    add(m.outline);
    return [
        ...out
    ];
}
