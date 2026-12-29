let utf8Fatal = null;
let cp1252 = null;
export function decodeText(bytes) {
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
        return {
            text: new TextDecoder('utf-16le').decode(bytes.subarray(2)),
            encoding: 'utf-16le'
        };
    }
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
        return {
            text: new TextDecoder('utf-16be').decode(bytes.subarray(2)),
            encoding: 'utf-16be'
        };
    }
    let start = 0;
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3;
    const body = bytes.subarray(start);
    try {
        utf8Fatal ??= new TextDecoder('utf-8', {
            fatal: true
        });
        return {
            text: utf8Fatal.decode(body),
            encoding: 'utf-8'
        };
    } catch  {
        try {
            cp1252 ??= new TextDecoder('windows-1252');
            return {
                text: cp1252.decode(body),
                encoding: 'windows-1252'
            };
        } catch  {
            let s = '';
            for(let i = 0; i < body.length; i++)s += String.fromCharCode(body[i]);
            return {
                text: s,
                encoding: 'latin1'
            };
        }
    }
}
export function splitLines(text) {
    return text.split(/\r\n|\n|\r/);
}
export function splitLinesObv(text) {
    const lines = [];
    const n = text.length;
    let lineStart = 0;
    let s = 0;
    while(s < n){
        const c = text.charCodeAt(s);
        if (c === 10 || c === 13) {
            lines.push(text.slice(lineStart, s));
            s++;
            if (s < n) {
                const d = text.charCodeAt(s);
                if (d === 13 || d === 10) s++;
            }
            if (s < n) {
                lineStart = s;
            } else {
                lineStart = -1;
            }
        }
        s++;
    }
    if (lineStart >= 0 && lineStart < n) lines.push(text.slice(lineStart));
    return lines;
}
const WS = /\s+/;
export class Tokens {
    t;
    i = 0;
    constructor(line, sep = WS){
        const trimmed = line.trim();
        this.t = trimmed === '' ? [] : trimmed.split(sep);
    }
    get length() {
        return this.t.length;
    }
    get left() {
        return this.t.length - this.i;
    }
    peek() {
        return this.t[this.i];
    }
    str() {
        return this.t[this.i++] ?? '';
    }
    rest() {
        const r = this.t.slice(this.i).join(' ');
        this.i = this.t.length;
        return r;
    }
    num() {
        return toNum(this.t[this.i++]);
    }
    int() {
        return toInt(this.t[this.i++]);
    }
}
const NUM_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const INT_RE = /^[+-]?\d+$/;
export function toNum(s) {
    if (s === undefined || !NUM_RE.test(s)) return NaN;
    return Number(s);
}
export function toInt(s) {
    if (s === undefined || !INT_RE.test(s)) return NaN;
    return Number(s);
}
export function strtod(s, pos) {
    let i = pos;
    while(i < s.length && (s[i] === ' ' || s[i] === '\t'))i++;
    const m = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(s.slice(i, i + 64));
    if (!m) return [
        NaN,
        pos
    ];
    return [
        Number(m[0]),
        i + m[0].length
    ];
}
