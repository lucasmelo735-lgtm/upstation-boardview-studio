import { ParseError } from '../io/bytes.js';
import { decodeText, splitLines, toNum } from '../io/text.js';
import { BoardBuilder } from '../model/builder.js';
import { MOUNT_SMD, MOUNT_TH, PINKIND_TESTPOINT, SHAPE_CIRCLE, SHAPE_OBLONG, SHAPE_RECT, SHAPE_ROUNDRECT, SIDE_BOTH, SIDE_BOTTOM, SIDE_TOP } from '../model/types.js';
import { INCH } from './common.js';
const stripSlash = (n)=>n.includes('/') ? n.slice(1) : n;
function tokens(line) {
    const out = [];
    const re = /'([^']*)'|"([^"]*)"|(\S+)/g;
    let m;
    while(m = re.exec(line))out.push(m[1] ?? m[2] ?? m[3]);
    return out;
}
function records(text) {
    const out = [];
    let acc = '', start = 0;
    const lines = splitLines(text);
    for(let i = 0; i < lines.length; i++){
        const l = lines[i].trimEnd();
        if (!acc) start = i + 1;
        if (/\s-$/.test(l) || l === '-') {
            acc += l.slice(0, -1) + ' ';
            continue;
        }
        acc += l;
        const t = acc.trim();
        if (t) out.push({
            line: t,
            ln: start
        });
        acc = '';
    }
    if (acc.trim()) out.push({
        line: acc.trim(),
        ln: start
    });
    return out;
}
const SHAPES = {
    CIRCLE: SHAPE_CIRCLE,
    ROUND: SHAPE_CIRCLE,
    OCTAGON: SHAPE_CIRCLE,
    RECTANGLE: SHAPE_RECT,
    SQUARE: SHAPE_RECT,
    OBLONG: SHAPE_OBLONG,
    OVAL: SHAPE_OBLONG,
    ROUNDED_RECTANGLE: SHAPE_ROUNDRECT
};
const OUTLINE_PREFERENCE = [
    'BOARD_OUTLINE',
    'BOARD_ROUTING_OUTLINE',
    'BOARD_PLACEMENT_OUTLINE'
];
const BODY_PREFERENCE = [
    'COMPONENT_BODY_OUTLINE',
    'COMPONENT_PLACEMENT_OUTLINE'
];
function unitsOf(tok) {
    switch((tok ?? '').toLowerCase()){
        case 'mils':
        case 'mil':
            return {
                unit: 'mil',
                toMm: 0.0254,
                assumed: false
            };
        case 'mm':
        case 'millimeters':
            return {
                unit: 'mm',
                toMm: 1,
                assumed: false
            };
        case 'inches':
        case 'inch':
            return {
                unit: 'inch',
                toMm: 25.4,
                assumed: false
            };
        default:
            return INCH;
    }
}
const numsFrom = (t, from)=>{
    const out = [];
    for(let i = from; i + 1 < t.length; i += 2){
        const x = toNum(t[i]), y = toNum(t[i + 1]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) break;
        out.push(x, y);
    }
    return out;
};
export const cadPanelFormat = {
    id: 'cad-panel',
    name: 'Mentor Neutral File / CAD panel',
    extensions: [
        'cad',
        'neu',
        'fil'
    ],
    status: 'verified',
    summary: 'Mentor Graphics neutral file and "###Panel Added" CAD exports (COMP / C_PIN / NET records)',
    detect (s) {
        const h = s.headText;
        if (h.includes('###Panel Added') && /\b(C_PIN|COMP|B_UNITS)\b/.test(h)) return {
            confidence: 0.93,
            reason: '"###Panel Added" header with Mentor neutral records'
        };
        if (/^\s*B_UNITS\s+(Inches|Mils|Mm)\b/m.test(h) && /^\s*(COMP|BOARD|B_ATTR)\s/m.test(h)) return {
            confidence: 0.9,
            reason: 'Mentor neutral file (B_UNITS record)'
        };
        return null;
    },
    parse (ctx) {
        const recs = records(decodeText(ctx.file.bytes).text);
        const b = new BoardBuilder();
        b.units = INCH;
        const pads = new Map();
        const geoms = new Map();
        const outlines = new Map();
        let curGeom = null;
        for (const { line } of recs){
            const t = tokens(line);
            switch(t[0]){
                case 'B_UNITS':
                    b.units = unitsOf(t[1]);
                    break;
                case 'B_ATTR':
                    {
                        const name = t[1] ?? '';
                        if (/OUTLINE$/.test(name) && name.startsWith('BOARD')) {
                            const pts = numsFrom(t, 3);
                            if (pts.length >= 4) (outlines.get(name) ?? outlines.set(name, []).get(name)).push(pts);
                        }
                        break;
                    }
                case 'PAD':
                    {
                        const ps = pads.get(t[2]) ?? {
                            type: '',
                            drill: 0,
                            shapes: []
                        };
                        ps.type = t[3] ?? '';
                        ps.drill = toNum(t[4]) || 0;
                        pads.set(t[2], ps);
                        break;
                    }
                case 'P_SHAPE':
                    {
                        const ps = pads.get(t[1]) ?? {
                            type: '',
                            drill: 0,
                            shapes: []
                        };
                        const kind = (t[3] ?? '').toUpperCase();
                        const w = toNum(t[4]);
                        const h = kind === 'CIRCLE' || kind === 'ROUND' || kind === 'OCTAGON' || kind === 'SQUARE' ? w : toNum(t[5]);
                        if (Number.isFinite(w) && w > 0) ps.shapes.push({
                            layer: t[2] ?? '',
                            kind,
                            w,
                            h: Number.isFinite(h) && h > 0 ? h : w
                        });
                        pads.set(t[1], ps);
                        break;
                    }
                case 'GEOM':
                    curGeom = t[1] ?? null;
                    if (curGeom) geoms.set(curGeom, {
                        outlines: new Map()
                    });
                    break;
                case 'G_ATTR':
                    if (curGeom && BODY_PREFERENCE.includes(t[1] ?? '')) {
                        const pts = numsFrom(t, 3);
                        const g = geoms.get(curGeom).outlines;
                        if (pts.length >= 4) (g.get(t[1]) ?? g.set(t[1], []).get(t[1])).push(pts);
                    }
                    break;
                default:
                    if (!/^G_/.test(t[0] ?? '')) curGeom = null;
            }
        }
        const outlineName = OUTLINE_PREFERENCE.find((n)=>outlines.has(n));
        if (outlineName) for (const pl of outlines.get(outlineName))b.addOutlinePolyline(pl, pl[0] === pl[pl.length - 2] && pl[1] === pl[pl.length - 1]);
        const partByName = new Map();
        const pinByRef = new Map();
        let lastPart = -1;
        let netName = '';
        let seen = 0, missing = 0, testAccess = 0;
        const pinSeq = new Map();
        const padFor = (name, bottom)=>{
            const ps = name ? pads.get(name) : undefined;
            if (!ps || !ps.shapes.length) return null;
            const s = bottom ? ps.shapes.find((x)=>/BOT/i.test(x.layer)) ?? ps.shapes[ps.shapes.length - 1] : ps.shapes.find((x)=>!/BOT/i.test(x.layer)) ?? ps.shapes[0];
            return {
                shape: SHAPES[s.kind] ?? SHAPE_RECT,
                w: s.w,
                h: s.h,
                drill: ps.type === 'Thru' ? ps.drill : 0,
                thru: ps.type === 'Thru'
            };
        };
        const testRefs = new Map();
        for (const { line } of recs){
            if (!line.startsWith('N_TEST')) continue;
            const t = tokens(line);
            testAccess++;
            if (t[1] === 'PIN' && t[6] && !testRefs.has(t[6])) testRefs.set(t[6], testAccess);
        }
        for (const { line, ln } of recs){
            const t = tokens(line);
            const kw = t[0];
            if (kw === 'COMP') {
                seen++;
                const name = t[1] ?? '';
                const x = toNum(t[5]), y = toNum(t[6]);
                const bottom = t[7] !== '1';
                const rot = toNum(t[8]);
                const attrs = [];
                if (t[2] && t[2] !== '?') attrs.push([
                    'Part number',
                    t[2]
                ]);
                if (t[3] && t[3] !== '?') attrs.push([
                    'Device',
                    t[3]
                ]);
                let body = null;
                const g = t[4] ? geoms.get(t[4]) : undefined;
                if (g && Number.isFinite(x) && Number.isFinite(y)) {
                    const pls = BODY_PREFERENCE.map((n)=>g.outlines.get(n)).find(Boolean);
                    if (pls) {
                        const a = (Number.isFinite(rot) ? rot : 0) * Math.PI / 180;
                        const c = Math.cos(a), s = Math.sin(a);
                        const place = (lx, ly)=>{
                            const rx = lx * c - ly * s, ry = lx * s + ly * c;
                            return [
                                x + (bottom ? -rx : rx),
                                y + ry
                            ];
                        };
                        body = [];
                        for (const pl of pls){
                            let [px, py] = place(pl[0], pl[1]);
                            for(let i = 2; i + 1 < pl.length; i += 2){
                                const [qx, qy] = place(pl[i], pl[i + 1]);
                                body.push(px, py, qx, qy);
                                px = qx;
                                py = qy;
                            }
                        }
                    }
                }
                lastPart = b.addPart({
                    name,
                    side: bottom ? SIDE_BOTTOM : SIDE_TOP,
                    mount: MOUNT_SMD,
                    x: Number.isFinite(x) ? x : undefined,
                    y: Number.isFinite(y) ? y : undefined,
                    rot: Number.isFinite(rot) ? rot : undefined,
                    footprint: t[4] || null,
                    attrs: attrs.length ? attrs : null,
                    body: body && body.length ? body : null
                });
                partByName.set(name, lastPart);
            } else if (kw === 'C_PROP' && lastPart >= 0) {
                const props = new Map();
                for (const m of line.matchAll(/\(([A-Z_]+),"([^"]*)"/g))props.set(m[1], m[2]);
                const p = b.partInput(lastPart);
                const value = props.get('INSTPAR') || props.get('VALUE');
                if (value) p.value = value;
                const desc = props.get('DESC');
                if (desc) p.attrs = [
                    ...p.attrs ?? [],
                    [
                        'Description',
                        desc
                    ]
                ];
            } else if (kw === 'C_PIN') {
                seen++;
                const ref = t[1] ?? '';
                const dash = ref.indexOf('-');
                let pname = dash >= 0 ? ref.slice(0, dash) : ref;
                let pinNo = dash >= 0 ? ref.slice(dash + 1) : '';
                if (!partByName.has(pname)) {
                    for(let d = ref.lastIndexOf('-'); d > 0; d = ref.lastIndexOf('-', d - 1))if (partByName.has(ref.slice(0, d))) {
                        pname = ref.slice(0, d);
                        pinNo = ref.slice(d + 1);
                        break;
                    }
                }
                const x = toNum(t[2]), y = toNum(t[3]);
                const net = stripSlash(t[8] ?? '');
                if (!Number.isFinite(x) || !Number.isFinite(y)) {
                    b.warn('cad.pin', 'Malformed C_PIN line skipped', {
                        line: ln
                    });
                    continue;
                }
                const p = partByName.get(pname);
                if (p === undefined) missing++;
                const k = (pinSeq.get(p ?? -1) ?? 0) + 1;
                pinSeq.set(p ?? -1, k);
                const bottomPin = t[5] === '2' || p !== undefined && b.partInput(p).side === SIDE_BOTTOM;
                const pad = padFor(t[7], bottomPin);
                if (pad?.thru && p !== undefined) b.partInput(p).mount = MOUNT_TH;
                const idx = b.addPin({
                    part: p ?? -1,
                    x,
                    y,
                    net,
                    number: pinNo || String(k),
                    ...pad ? {
                        shape: pad.shape,
                        w: pad.w,
                        h: pad.h,
                        hole: pad.drill || undefined,
                        side: pad.thru ? SIDE_BOTH : undefined
                    } : {},
                    rot: Number.isFinite(toNum(t[6])) ? toNum(t[6]) : undefined,
                    probe: testRefs.get(ref)
                });
                pinByRef.set(ref, idx);
            }
        }
        testAccess = 0;
        for (const { line, ln } of recs){
            const t = tokens(line);
            const kw = t[0];
            if (kw === 'NET') {
                seen++;
                netName = stripSlash(t[1] ?? '');
            } else if (kw === 'N_VIA') {
                seen++;
                const x = toNum(t[1]), y = toNum(t[2]);
                if (!Number.isFinite(x) || !Number.isFinite(y)) {
                    b.warn('cad.via', 'Malformed N_VIA line skipped', {
                        line: ln
                    });
                    continue;
                }
                const pad = padFor(t[3], false);
                b.addVia(x, y, pad ? Math.max(pad.w, pad.h) : 0, netName);
            } else if (kw === 'N_TEST') {
                const x = toNum(t[2]), y = toNum(t[3]);
                if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                testAccess++;
                const onPin = t[1] === 'PIN' && t[6] ? pinByRef.get(t[6]) : undefined;
                if (onPin === undefined) {
                    const pad = padFor(t[5], t[4] === 'BOT');
                    b.addPin({
                        part: -1,
                        x,
                        y,
                        net: netName,
                        kind: PINKIND_TESTPOINT,
                        side: t[4] === 'BOT' ? SIDE_BOTTOM : SIDE_TOP,
                        number: String(testAccess),
                        probe: testAccess,
                        ...pad ? {
                            shape: pad.shape,
                            w: pad.w,
                            h: pad.h
                        } : {}
                    });
                }
            } else if (kw === 'HOLE' && t[1] === 'NPTH') {
                const x = toNum(t[2]), y = toNum(t[3]), d = toNum(t[4]);
                if (Number.isFinite(x) && Number.isFinite(y)) b.addVia(x, y, Number.isFinite(d) ? d : 0, null);
            }
        }
        if (!seen) throw new ParseError('cad.empty', 'No COMP/C_PIN records found');
        if (missing) b.warn('cad.unknownpart', `${missing} C_PIN record(s) reference an undefined COMP; shown as unowned`);
        if (!outlineName) b.info('cad.nooutline', 'No board outline attribute (BOARD_OUTLINE / BOARD_ROUTING_OUTLINE / BOARD_PLACEMENT_OUTLINE) in the file');
        const variant = recs.some((r)=>r.line.startsWith('B_UNITS')) ? 'Mentor neutral file' : 'CAD panel export';
        return b.finish({
            fileName: ctx.file.name,
            fileSize: ctx.file.bytes.length,
            formatId: this.id,
            formatName: this.name,
            variant,
            extraFiles: []
        });
    }
};
