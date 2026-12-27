import { ParseError } from '../io/bytes.js';
import { BoardBuilder } from '../model/builder.js';
import { MOUNT_SMD, MOUNT_TH, SHAPE_CIRCLE, SHAPE_OBLONG, SHAPE_RECT, SIDE_BOTH, SIDE_BOTTOM, SIDE_TOP } from '../model/types.js';
import { parseAllegro15 } from './allegro15.js';
export const ALLEGRO_RELEASES = {
    0x00120000: '15.x',
    0x00120100: '15.5',
    0x00120200: '15.7',
    0x00130000: '16.0',
    0x00130400: '16.2',
    0x00130c00: '16.4',
    0x00131000: '16.5',
    0x00131500: '16.6',
    0x00140400: '17.2',
    0x00140900: '17.4',
    0x00141500: '17.5',
    0x00150000: '18.0',
    0x00150200: '18.0',
    0x00160100: '18.x'
};
const SIZE16 = {
    0x01: 80,
    0x02: 36,
    0x04: 20,
    0x05: 60,
    0x06: 36,
    0x07: 40,
    0x08: 24,
    0x09: 44,
    0x0a: 68,
    0x0c: 56,
    0x0d: 40,
    0x0e: 60,
    0x0f: 56,
    0x10: 32,
    0x11: 24,
    0x12: 28,
    0x14: 32,
    0x15: 40,
    0x16: 40,
    0x17: 40,
    0x1b: 56,
    0x1e: 24,
    0x20: 40,
    0x22: 40,
    0x23: 84,
    0x24: 52,
    0x26: 20,
    0x28: 68,
    0x2b: 72,
    0x2c: 36,
    0x2d: 64,
    0x2e: 36,
    0x2f: 32,
    0x30: 44,
    0x32: 76,
    0x33: 72,
    0x34: 32,
    0x35: 124,
    0x37: 428,
    0x38: 52,
    0x39: 60,
    0x3a: 16
};
const SIZE17 = {
    0x01: 84,
    0x02: 72,
    0x04: 20,
    0x05: 68,
    0x06: 40,
    0x07: 48,
    0x08: 32,
    0x09: 48,
    0x0a: 72,
    0x0b: 72,
    0x0c: 64,
    0x0d: 44,
    0x0e: 68,
    0x0f: 60,
    0x10: 36,
    0x11: 24,
    0x12: 28,
    0x14: 36,
    0x15: 44,
    0x16: 44,
    0x17: 44,
    0x1b: 60,
    0x1e: 28,
    0x20: 40,
    0x22: 44,
    0x23: 84,
    0x24: 56,
    0x26: 24,
    0x28: 76,
    0x2b: 76,
    0x2c: 44,
    0x2d: 72,
    0x2e: 40,
    0x2f: 32,
    0x30: 56,
    0x32: 84,
    0x33: 80,
    0x34: 36,
    0x35: 124,
    0x37: 428,
    0x38: 52,
    0x39: 60,
    0x3a: 16
};
const TABLE36_16 = {
    0x02: 100,
    0x03: 32,
    0x06: 208,
    0x08: 32,
    0x0b: 1016,
    0x0f: 20
};
const TABLE36_17 = {
    0x02: 108,
    0x06: 8,
    0x08: 64,
    0x0b: 1016,
    0x0c: 232,
    0x0d: 200,
    0x0f: 20,
    0x10: 108
};
const F16 = {
    fpRot: 24,
    fpX: 28,
    fpY: 32,
    fpRef: 12,
    fpPad: 40,
    refStr: 20,
    padNet: 12,
    padNext: 20,
    padDef: 32,
    padBox: 60,
    viaNet: 12,
    viaX: 24,
    viaPs: 36,
    viaBox: 56,
    trkNet: 12,
    trkSeg: 48,
    shpSeg: 32,
    shpBox: 52,
    segW: 20,
    arcD: 40,
    psDrill: 16,
    psType: 88
};
const F17 = {
    fpRot: 28,
    fpX: 32,
    fpY: 36,
    fpRef: 40,
    fpPad: 48,
    refStr: 28,
    padNet: 12,
    padNext: 24,
    padDef: 36,
    padBox: 68,
    viaNet: 12,
    viaX: 32,
    viaPs: 44,
    viaBox: 64,
    trkNet: 12,
    trkSeg: 56,
    shpSeg: 40,
    shpBox: 60,
    segW: 24,
    arcD: 44,
    psDrill: 64,
    psType: 1020
};
const LAYOUT16 = {
    v17: false,
    sizes: SIZE16,
    table36: TABLE36_16,
    f: F16
};
const LAYOUT17 = {
    v17: true,
    sizes: SIZE17,
    table36: TABLE36_17,
    f: F17
};
const MAX_COORD = 10_000_000;
function padShape(v17, code) {
    if (v17) return code === 6 ? SHAPE_RECT : code === 2 ? SHAPE_CIRCLE : code === 22 ? SHAPE_OBLONG : SHAPE_RECT;
    return code === 2 ? SHAPE_CIRCLE : code === 6 ? SHAPE_OBLONG : SHAPE_RECT;
}
class AllegroFile {
    b;
    v;
    strings = new Map();
    L;
    constructor(bytes){
        this.b = bytes;
        this.v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        this.L = bytes.length >= 4 && bytes[2] >= 0x14 ? LAYOUT17 : LAYOUT16;
    }
    u8 = (o)=>this.b[o];
    u16 = (o)=>this.v.getUint16(o, true);
    u32 = (o)=>this.v.getUint32(o, true);
    i32 = (o)=>this.v.getInt32(o, true);
    f64(o) {
        const t = new DataView(new ArrayBuffer(8));
        t.setUint32(0, this.u32(o));
        t.setUint32(4, this.u32(o + 4));
        return t.getFloat64(0);
    }
    readStrings() {
        const n = this.u32(0x194);
        if (n > this.b.length / 5) throw new ParseError('allegro.strings', `Implausible string count ${n}`, {
            offset: 0x194
        });
        let p = 0x1200;
        for(let i = 0; i < n; i++){
            if (p + 4 > this.b.length) throw new ParseError('allegro.strings', 'String table runs past the end of the file', {
                offset: p
            });
            const id = this.u32(p);
            let e = p + 4;
            while(e < this.b.length && this.b[e] !== 0)e++;
            let s = '';
            for(let j = p + 4; j < e; j++)s += String.fromCharCode(this.b[j]);
            this.strings.set(id, s);
            p = e + 1 + 3 & ~3;
        }
        return p;
    }
    size(p) {
        const tag = this.b[p];
        const v17 = this.L.v17;
        const fixed = this.L.sizes[tag];
        if (fixed) return fixed;
        switch(tag){
            case 0x1c:
                return v17 ? 948 + 144 * this.u16(p + 44) : 392 + 84 * this.u16(p + 50);
            case 0x21:
                return this.u32(p + 4);
            case 0x1d:
                return (v17 ? 28 : 24) + 56 * this.u16(p + 22) + 256 * this.u16(p + 20);
            case 0x1f:
                return 52 + 278 * this.u16(p + 26) + 3 & ~3;
            case 0x31:
                return 24 + (this.u16(p + 22) + 3 & ~3);
            case 0x3c:
                return 12 + 4 * this.u32(p + 8);
            case 0x2a:
                return 8 + 12 * this.u16(p + 2);
            case 0x36:
                {
                    const e = this.L.table36[this.u16(p + 2)];
                    return e ? v17 ? 32 + this.u32(p + 16) * e : 28 + this.u32(p + 12) * e : 0;
                }
            case 0x03:
                {
                    const h = v17 ? 8 : 0;
                    const t = this.b[p + 12 + (v17 ? 4 : 0)];
                    const len = this.u16(p + 14 + (v17 ? 4 : 0));
                    const n = this.u32(p + 16 + h);
                    if (t === 0x68 || t === 0x6b || t === 0x73) return 16 + h + (len + 3 & ~3);
                    if (t === 0x6c) return 20 + h + 4 * n;
                    if (t === 0x65) return 16 + h;
                    if (t === 0x64 || t === 0x66 || t === 0x67 || t === 0x6a) return 20 + h;
                    if (t === 0x69) return 24 + h;
                    if (t === 0x6e) return 20 + h + (n + 3 & ~3);
                    if (t === 0x6f) return 20 + h + 4 * n;
                    return 0;
                }
            default:
                return 0;
        }
    }
    walk(start, progress) {
        const b = this.b;
        const cap = Math.max(1024, Math.floor((b.length - start) / 16));
        let tags = new Uint8Array(cap), offs = new Uint32Array(cap);
        let count = 0, resyncs = 0;
        const byKey = new Map();
        const keyLike = this.L.v17 ? (v)=>v > 0 && v < 0x01000000 : (v)=>v >= 0x01000000 && v < 0x80000000;
        let p = start;
        let nextTick = 0;
        while(p + 12 <= b.length){
            if (this.u32(p) === 0) {
                p += 4;
                continue;
            }
            const sz = this.size(p);
            if (sz < 8 || p + sz > b.length) {
                let q = p + 4;
                const lim = Math.min(b.length - 12, p + (1 << 20));
                for(; q < lim; q += 4)if (b[q] > 0 && b[q] < 0x40 && b[q + 1] === 0 && keyLike(this.u32(q + 4)) && this.size(q) >= 8) break;
                if (q >= lim) break;
                resyncs++;
                p = q;
                continue;
            }
            if (count === tags.length) {
                const t2 = new Uint8Array(tags.length * 2), o2 = new Uint32Array(offs.length * 2);
                t2.set(tags);
                o2.set(offs);
                tags = t2;
                offs = o2;
            }
            tags[count] = b[p];
            offs[count] = p;
            const key = this.u32(p + 4);
            if (key && !byKey.has(key)) byKey.set(key, count);
            count++;
            p += sz;
            if (progress && p > nextTick) {
                nextTick = p + (b.length >> 4);
                progress(p / b.length);
            }
        }
        return {
            tags,
            offs,
            count,
            byKey,
            resyncs
        };
    }
}
export const allegroFormat = {
    id: 'allegro',
    name: 'Cadence Allegro board',
    extensions: [
        'brd'
    ],
    status: 'partial',
    summary: 'Native Allegro .brd database (15.x–17.x): parts, pins, nets, vias, traces and outline — no Allegro or KiCad needed',
    detect (_s, f) {
        const b = f.bytes;
        if (b.length >= 0x200) {
            const tag = String.fromCharCode(b[0xf8], b[0xf9], b[0xfa]);
            if (tag === 'all' || tag === 'vie' || tag === 'dbd') return {
                confidence: 0.9,
                reason: `Allegro database marker "${tag}" at 0xF8`
            };
        }
        return null;
    },
    parse (ctx) {
        const a = new AllegroFile(ctx.file.bytes);
        const b = ctx.file.bytes;
        const magic = a.u32(0);
        const release = ALLEGRO_RELEASES[(magic & 0xffffff00) >>> 0] ?? null;
        const verText = String.fromCharCode(...b.subarray(0xf8, 0xf8 + 32)).replace(/[^\x20-\x7e].*$/s, '').replace(/[./]+$/, '');
        const major = magic >>> 16 & 0xff;
        if (major === 0x12) return parseAllegro15(ctx, release);
        if (major !== 0x13 && major !== 0x14) {
            throw new ParseError('unsupported.allegro', major < 0x13 ? `This is a Cadence Allegro board${release ? ` from Allegro ${release}` : ''}${verText ? ` ("${verText}")` : ''}. Releases before 15 use an older record layout that is not supported yet. If Allegro 15 or later is available, opening and saving the board there makes it readable.` : `This is a Cadence Allegro board${release ? ` from Allegro ${release}` : ''}${verText ? ` ("${verText}")` : ''}. This newer release's record layout is not supported yet.`);
        }
        const what = `Cadence Allegro ${release ?? ''} board${verText ? ` ("${verText}")` : ''}`.replace('  ', ' ');
        if (b.length < 0x1200) throw new ParseError('allegro.truncated', `This ${what} is truncated: it ends inside the file header (${b.length} bytes).`);
        ctx.progress('Reading strings');
        const start = a.readStrings();
        ctx.progress('Reading records', 0);
        const w = a.walk(start, (f)=>ctx.progress('Reading records', f));
        const at = (key, tag)=>{
            const i = w.byKey.get(key);
            return i !== undefined && w.tags[i] === tag ? w.offs[i] : -1;
        };
        const str = (id)=>a.strings.get(id) ?? '';
        const F = a.L.f;
        const bb = new BoardBuilder();
        bb.units = {
            unit: 'mil',
            toMm: 0.0254,
            assumed: false
        };
        bb.metadata.push([
            'Allegro release',
            release ?? `magic 0x${magic.toString(16)}`
        ]);
        if (verText) bb.metadata.push([
            'Version',
            verText
        ]);
        const k = 0.01;
        function segPoints(o) {
            const x1 = a.i32(o + F.segW + 4), y1 = a.i32(o + F.segW + 8), x2 = a.i32(o + F.segW + 12), y2 = a.i32(o + F.segW + 16);
            if (b[o] !== 0x01) return [
                [
                    x1,
                    y1,
                    x2,
                    y2
                ]
            ];
            const cx = a.f64(o + F.arcD), cy = a.f64(o + F.arcD + 8), r = a.f64(o + F.arcD + 16);
            if (!(r > 0 && Number.isFinite(cx) && Number.isFinite(cy))) return [
                [
                    x1,
                    y1,
                    x2,
                    y2
                ]
            ];
            const cw = (b[o + 3] & 0x40) !== 0;
            const a0 = Math.atan2(y1 - cy, x1 - cx);
            let sweep = Math.atan2(y2 - cy, x2 - cx) - a0;
            if (cw) {
                if (sweep >= 0) sweep -= 2 * Math.PI;
            } else if (sweep <= 0) sweep += 2 * Math.PI;
            const n = Math.max(2, Math.ceil(Math.abs(sweep) / (Math.PI / 18)));
            const out = [];
            let px = x1, py = y1;
            for(let j = 1; j <= n; j++){
                const ang = a0 + sweep * j / n;
                const qx = j === n ? x2 : cx + r * Math.cos(ang), qy = j === n ? y2 : cy + r * Math.sin(ang);
                out.push([
                    px,
                    py,
                    qx,
                    qy
                ]);
                px = qx;
                py = qy;
            }
            return out;
        }
        const netNames = new Map();
        let unnamed = 0;
        const netOfAssign = (key)=>{
            const o4 = at(key, 0x04);
            if (o4 < 0) return null;
            const netKey = a.u32(o4 + 12);
            const o1b = at(netKey, 0x1b);
            if (o1b < 0) return null;
            let n = netNames.get(netKey);
            if (n === undefined) {
                n = str(a.u32(o1b + 12)) || `N$${++unnamed}`;
                netNames.set(netKey, n);
            }
            return n;
        };
        let nLayers = 1;
        for(let i = 0; i < w.count; i++){
            const o = w.offs[i];
            if (w.tags[i] === 0x05 && b[o + 2] === 6 && b[o + 3] < 64) nLayers = Math.max(nLayers, b[o + 3] + 1);
            else if (w.tags[i] === 0x1c && a.i32(o + 16) > 0) nLayers = Math.max(nLayers, Math.min(64, a.u16(o + 50)));
        }
        const names = [];
        for(let i = 0; i < w.count && !names.length; i++){
            if (w.tags[i] !== 0x2a) continue;
            const o = w.offs[i];
            const n = a.u16(o + 2);
            if (n !== nLayers) continue;
            const list = Array.from({
                length: n
            }, (_, j)=>str(a.u32(o + 4 + 12 * j)));
            if (/TOP/i.test(list[0]) && /BOT/i.test(list[n - 1])) names.push(...list);
        }
        bb.layers = Array.from({
            length: nLayers
        }, (_, i)=>({
                id: i,
                name: names[i] || (i === 0 ? 'Top' : i === nLayers - 1 ? 'Bottom' : `Inner ${i}`),
                kind: i === 0 ? 'top' : i === nLayers - 1 ? 'bottom' : 'inner'
            }));
        ctx.progress('Building board');
        const partOrigins = [];
        const unnamedByFootprint = new Map();
        let brokenChains = 0, anonymous = 0;
        const groupToFp = new Map();
        for(let i = 0; i < w.count; i++){
            if (w.tags[i] !== 0x14) continue;
            const go = w.offs[i];
            const owner = a.u32(go + 12);
            const oi = w.byKey.get(owner);
            if (oi !== undefined && w.tags[oi] === 0x2d) groupToFp.set(a.u32(go + 4), owner);
        }
        const bodyByFp = new Map();
        for(let i = 0; i < w.count; i++){
            const t = w.tags[i];
            if (t !== 0x15 && t !== 0x16 && t !== 0x17 && t !== 0x01) continue;
            const so = w.offs[i];
            const fpKey = groupToFp.get(a.u32(so + 12));
            if (fpKey === undefined) continue;
            const arr = bodyByFp.get(fpKey) ?? bodyByFp.set(fpKey, []).get(fpKey);
            for (const p of segPoints(so)){
                if (p[0] === p[2] && p[1] === p[3]) continue;
                arr.push(p[0] * k, p[1] * k, p[2] * k, p[3] * k);
            }
        }
        for(let i = 0; i < w.count; i++){
            if (w.tags[i] !== 0x2d) continue;
            const fp = w.offs[i];
            const o7 = at(a.u32(fp + F.fpRef), 0x07);
            const ref = o7 >= 0 ? str(a.u32(o7 + F.refStr)) : '';
            const bottom = (b[fp + 2] & 1) === 1;
            const rot = a.i32(fp + F.fpRot) / 1000;
            const ox = a.i32(fp + F.fpX), oy = a.i32(fp + F.fpY);
            const c = Math.cos(rot * Math.PI / 180), s = Math.sin(rot * Math.PI / 180);
            if (!ref && at(a.u32(fp + F.fpPad), 0x32) < 0) {
                anonymous++;
                continue;
            }
            partOrigins.push([
                ox,
                oy
            ]);
            let footprint = '';
            for(let key = a.u32(fp + 8), guard = 0; key && guard < 10000; guard++){
                const j = w.byKey.get(key);
                if (j === undefined) break;
                if (w.tags[j] === 0x2b) {
                    footprint = str(a.u32(w.offs[j] + 8));
                    break;
                }
                if (w.tags[j] !== 0x2d) break;
                key = a.u32(w.offs[j] + 8);
            }
            let name = ref;
            if (!name) {
                const base = footprint || 'UNNAMED';
                const n = (unnamedByFootprint.get(base) ?? 0) + 1;
                unnamedByFootprint.set(base, n);
                name = `${base}#${n}`;
            }
            const body = bodyByFp.get(a.u32(fp + 4)) ?? null;
            const pi = bb.addPart({
                name,
                side: bottom ? SIDE_BOTTOM : SIDE_TOP,
                mount: MOUNT_SMD,
                x: ox * k,
                y: oy * k,
                rot: (rot % 360 + 360) % 360,
                footprint: footprint || null,
                mechanical: !ref,
                body: body && body.length ? body : null
            });
            const self = a.u32(fp + 4);
            let th = false;
            for(let key = a.u32(fp + F.fpPad), guard = 0; key && key !== self && guard < 20000; guard++){
                const o = at(key, 0x32);
                if (o < 0) {
                    brokenChains++;
                    break;
                }
                const od = at(a.u32(o + F.padDef), 0x0d);
                let lx = od >= 0 ? a.i32(od + 16) : 0;
                const ly = od >= 0 ? a.i32(od + 20) : 0;
                if (bottom) lx = -lx;
                const x = ox + lx * c - ly * s, y = oy + lx * s + ly * c;
                const ps = od >= 0 ? at(a.u32(od + 24), 0x1c) : -1;
                const drill = ps >= 0 ? a.i32(ps + F.psDrill) : 0;
                const type = ps >= 0 && F.psType && F.psType + 4 <= a.size(ps) ? a.u32(ps + F.psType) : 0;
                if (drill > 0) th = true;
                const w0 = a.i32(o + F.padBox + 8) - a.i32(o + F.padBox), h0 = a.i32(o + F.padBox + 12) - a.i32(o + F.padBox + 4);
                bb.addPin({
                    part: pi,
                    x: x * k,
                    y: y * k,
                    number: od >= 0 ? str(a.u32(od + 8)) : '',
                    net: netOfAssign(a.u32(o + F.padNet)),
                    side: drill > 0 ? SIDE_BOTH : undefined,
                    shape: padShape(a.L.v17, type),
                    w: Math.max(0, w0) * k,
                    h: Math.max(0, h0) * k,
                    hole: drill > 0 ? drill * k : undefined
                });
                key = a.u32(o + F.padNext);
            }
            if (th) bb.partInput(pi).mount = MOUNT_TH;
        }
        const seg = (o, layer, net)=>{
            const width = a.i32(o + F.segW) * k;
            for (const [x1, y1, x2, y2] of segPoints(o)){
                if (x1 === x2 && y1 === y2) continue;
                if (layer < 0) bb.addOutlineSeg(x1 * k, y1 * k, x2 * k, y2 * k);
                else bb.addTrace(x1 * k, y1 * k, x2 * k, y2 * k, width, layer, net);
            }
        };
        const walkSegments = (owner, first, layer, net)=>{
            const self = a.u32(owner + 4);
            for(let key = first, guard = 0; key && key !== self && guard < 100000; guard++){
                const i = w.byKey.get(key);
                if (i === undefined) break;
                const t = w.tags[i];
                if (t !== 0x01 && t !== 0x15 && t !== 0x16 && t !== 0x17) break;
                seg(w.offs[i], layer, net);
                key = a.u32(w.offs[i] + 8);
            }
        };
        let outline = 0;
        const geometry = new Map();
        for(let i = 0; i < w.count; i++){
            const t = w.tags[i], o = w.offs[i];
            if (t === 0x33) {
                const vx = a.i32(o + F.viaX), vy = a.i32(o + F.viaX + 4);
                if (at(a.u32(o + F.viaPs), 0x1c) < 0 || Math.abs(vx) > MAX_COORD || Math.abs(vy) > MAX_COORD) continue;
                const box = a.i32(o + F.viaBox + 8) - a.i32(o + F.viaBox);
                bb.addVia(vx * k, vy * k, Math.max(0, Math.min(box, 1e6)) * k, netOfAssign(a.u32(o + F.viaNet)));
            } else if (t === 0x05 && b[o + 2] === 6) {
                walkSegments(o, a.u32(o + F.trkSeg), b[o + 3], netOfAssign(a.u32(o + F.trkNet)));
            } else if (t === 0x28 && b[o + 2] === 1) {
                const sub = b[o + 3];
                (geometry.get(sub) ?? geometry.set(sub, []).get(sub)).push(o);
            }
        }
        const subs = new Set([
            0xfd,
            0xea
        ].filter((x)=>geometry.has(x)));
        for(let i = 0; i < w.count; i++){
            if (w.tags[i] !== 0x2a) continue;
            const o = w.offs[i];
            const n = a.u16(o + 2);
            for(let j = 0; j < n && j < 0xf0; j++){
                const name = str(a.u32(o + 4 + 12 * j));
                if (/OUTLINE/i.test(name) && !/PANEL|OLD|TEST|PKG|PLACE|ROUTE|DIM|KEEP|SILK|ASSEM/i.test(name) && geometry.has(j)) subs.add(j);
            }
        }
        const boxOf = (list)=>{
            let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            for (const o of list){
                x0 = Math.min(x0, a.i32(o + F.shpBox));
                y0 = Math.min(y0, a.i32(o + F.shpBox + 4));
                x1 = Math.max(x1, a.i32(o + F.shpBox + 8));
                y1 = Math.max(y1, a.i32(o + F.shpBox + 12));
            }
            return [
                x0,
                y0,
                x1,
                y1
            ];
        };
        const inside = (bx)=>partOrigins.filter(([x, y])=>x >= bx[0] && x <= bx[2] && y >= bx[1] && y <= bx[3]).length;
        const area = (bx)=>(bx[2] - bx[0]) * (bx[3] - bx[1]);
        const fits = [
            ...subs
        ].map((x)=>({
                x,
                box: boxOf(geometry.get(x))
            })).filter((c)=>inside(c.box) >= partOrigins.length * 0.9);
        const rank = (x)=>x === 0xfd ? 0 : x === 0xea ? 1 : 2;
        fits.sort((p, q)=>rank(p.x) - rank(q.x) || area(p.box) - area(q.box));
        if (fits.length) for (const o of geometry.get(fits[0].x)){
            walkSegments(o, a.u32(o + F.shpSeg), -1, null);
            outline++;
        }
        if (brokenChains) bb.warn('allegro.chain', `${brokenChains} footprint pad list(s) could not be followed completely`);
        if (anonymous) bb.info('allegro.symbols', `${anonymous} symbol(s) without reference designator or pads (drawings, logos) are not shown`);
        if (w.resyncs) bb.info('allegro.resync', `${w.resyncs} record(s) of unknown layout were skipped`);
        if (!outline) bb.info('allegro.nooutline', 'No board outline shape (Board Geometry / Outline) was found; the outline is derived from the parts');
        return bb.finish({
            fileName: ctx.file.name,
            fileSize: ctx.file.bytes.length,
            formatId: this.id,
            formatName: this.name,
            variant: release ? `Allegro ${release}` : null,
            extraFiles: []
        });
    }
};
export const _allegro = {
    AllegroFile
};
