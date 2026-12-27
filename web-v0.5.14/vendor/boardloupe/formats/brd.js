import { ParseError, startsWithBytes } from '../io/bytes.js';
import { decodeText, splitLines, Tokens } from '../io/text.js';
import { BoardBuilder } from '../model/builder.js';
import { MOUNT_SMD, MOUNT_TH, PINKIND_TESTPOINT, SIDE_BOTH, SIDE_BOTTOM, SIDE_TOP } from '../model/types.js';
import { MIL } from './common.js';
const ENCODED_HEADER = [
    0x23,
    0xe2,
    0x63,
    0x28
];
export function decodeBrdBytes(src) {
    const out = new Uint8Array(src.length);
    for(let i = 0; i < src.length; i++){
        const b = src[i];
        if (b === 13 || b === 10 || b === 0) out[i] = b;
        else out[i] = ~(b << 2 & 0xff | b >> 6) & 0xff;
    }
    return out;
}
export function brdSideFromTypeLayer(t) {
    if (t === 1 || t >= 4 && t < 8) return SIDE_TOP;
    if (t === 2 || t >= 8) return SIDE_BOTTOM;
    return SIDE_BOTH;
}
export const brdFormat = {
    id: 'brd-testlink',
    name: 'BoardView BRD (Test_Link)',
    extensions: [
        'brd',
        'bv'
    ],
    status: 'verified',
    summary: 'ASCII "str_length/var_data" boardview, plain or byte-obfuscated',
    detect (s) {
        if (startsWithBytes(s.head, ENCODED_HEADER)) return {
            confidence: 0.97,
            variant: 'obfuscated',
            reason: 'Obfuscated Test_Link header (23 E2 63 28)'
        };
        if (s.headText.includes('str_length:') && s.headText.includes('var_data:')) return {
            confidence: 0.95,
            variant: 'plain',
            reason: 'Contains "str_length:" and "var_data:" sections'
        };
        return null;
    },
    parse (ctx) {
        let bytes = ctx.file.bytes;
        const encoded = startsWithBytes(bytes, ENCODED_HEADER);
        if (encoded) bytes = decodeBrdBytes(bytes);
        const { text } = decodeText(bytes);
        const lines = splitLines(text);
        const b = new BoardBuilder();
        b.units = MIL;
        let block = 0;
        let nFormat = -1, nParts = -1, nPins = -1, nNails = -1;
        const outline = [];
        const parts = [];
        let pinsSeen = 0;
        const nails = [];
        const pins = [];
        let sawHeader = false;
        for(let li = 0; li < lines.length; li++){
            const raw = lines[li].trim();
            if (!raw) continue;
            const line = li + 1;
            switch(raw){
                case 'str_length:':
                    block = 1;
                    sawHeader = true;
                    continue;
                case 'var_data:':
                    block = 2;
                    sawHeader = true;
                    continue;
                case 'Format:':
                case 'format:':
                    block = 3;
                    continue;
                case 'Parts:':
                case 'Pins1:':
                    block = 4;
                    continue;
                case 'Pins:':
                case 'Pins2:':
                    block = 5;
                    continue;
                case 'Nails:':
                    block = 6;
                    continue;
            }
            const t = new Tokens(raw);
            switch(block){
                case 2:
                    {
                        nFormat = t.int();
                        nParts = t.int();
                        nPins = t.int();
                        nNails = t.int();
                        if ([
                            nFormat,
                            nParts,
                            nPins,
                            nNails
                        ].some((v)=>!(v >= 0))) {
                            b.warn('brd.vardata', `Malformed var_data counts: "${raw}"`, {
                                line
                            });
                        }
                        break;
                    }
                case 3:
                    {
                        const x = t.num(), y = t.num();
                        if (!Number.isFinite(x) || !Number.isFinite(y)) {
                            b.warn('brd.format', 'Malformed outline vertex line skipped', {
                                line
                            });
                            break;
                        }
                        outline.push(x, y);
                        break;
                    }
                case 4:
                    {
                        const name = t.str();
                        const tl = t.int();
                        t.int();
                        if (!Number.isFinite(tl)) {
                            b.warn('brd.part', 'Malformed part line (bad type/layer) — treated as both sides', {
                                line
                            });
                        }
                        const side = brdSideFromTypeLayer(Number.isFinite(tl) ? tl : 0);
                        parts.push(b.addPart({
                            name,
                            side,
                            mount: Number.isFinite(tl) ? tl & 0xc ? MOUNT_SMD : MOUNT_TH : undefined
                        }));
                        break;
                    }
                case 5:
                    {
                        const x = t.num(), y = t.num(), probe = t.int(), part = t.int();
                        const net = t.left ? t.str() : '';
                        if (![
                            x,
                            y,
                            part
                        ].every(Number.isFinite)) {
                            b.warn('brd.pin', 'Malformed pin line skipped', {
                                line
                            });
                            break;
                        }
                        pins.push({
                            x,
                            y,
                            probe,
                            part,
                            net,
                            line
                        });
                        pinsSeen++;
                        break;
                    }
                case 6:
                    {
                        const probe = t.int(), x = t.num(), y = t.num(), side = t.int();
                        const net = t.left ? t.str() : '';
                        if (![
                            x,
                            y
                        ].every(Number.isFinite)) {
                            b.warn('brd.nail', 'Malformed nail line skipped', {
                                line
                            });
                            break;
                        }
                        nails.push({
                            probe,
                            x,
                            y,
                            side: side === 1 ? SIDE_TOP : SIDE_BOTTOM,
                            net,
                            line
                        });
                        break;
                    }
            }
        }
        if (!sawHeader && block === 0) throw new ParseError('brd.empty', 'No Test_Link sections found');
        const nailNet = new Map();
        for (const n of nails)nailNet.set(n.probe, n.net);
        let fromNail = 0;
        const seqInPart = new Map();
        for (const p of pins){
            let net = p.net;
            if (net === '' && nailNet.has(p.probe)) {
                net = nailNet.get(p.probe);
                fromNail++;
            }
            const partIdx = p.part - 1;
            if (partIdx < 0 || partIdx >= parts.length) {
                b.warn('brd.pinpart', `Pin references part ${p.part}, but only ${parts.length} parts are defined`, {
                    line: p.line
                });
            }
            const k = (seqInPart.get(partIdx) ?? 0) + 1;
            seqInPart.set(partIdx, k);
            b.addPin({
                part: partIdx >= 0 && partIdx < parts.length ? parts[partIdx] : -1,
                x: p.x,
                y: p.y,
                net,
                number: String(k),
                probe: Number.isFinite(p.probe) ? p.probe : undefined
            });
        }
        if (fromNail) b.info('brd.lenovo', `${fromNail} pin net name(s) resolved through nail probe numbers (Lenovo variant).`);
        for (const n of nails){
            b.addPin({
                part: -1,
                x: n.x,
                y: n.y,
                net: n.net,
                side: n.side,
                kind: PINKIND_TESTPOINT,
                number: String(n.probe),
                probe: n.probe
            });
        }
        b.addOutlinePolyline(outline, false);
        const chk = (want, got, what)=>{
            if (want >= 0 && want !== got) b.warn(`brd.count.${what}`, `var_data declares ${want} ${what}, file contains ${got}`);
        };
        chk(nFormat, outline.length / 2, 'outline points');
        chk(nParts, parts.length, 'parts');
        chk(nPins, pinsSeen, 'pins');
        chk(nNails, nails.length, 'nails');
        b.metadata.push([
            'Pin numbers',
            'Positional (order within part; the format has no pin names)'
        ]);
        if (encoded) b.metadata.push([
            'Encoding',
            'Obfuscated Test_Link (decoded)'
        ]);
        if (parts.length === 0 && pinsSeen === 0) throw new ParseError('brd.nodata', 'The file has Test_Link headers but no parts or pins');
        return b.finish({
            fileName: ctx.file.name,
            fileSize: ctx.file.bytes.length,
            formatId: this.id,
            formatName: this.name,
            variant: encoded ? 'obfuscated' : 'plain',
            extraFiles: []
        });
    }
};
