import { ParseError } from './bytes.js';
export const MDB_BOOL = 0x01, MDB_BYTE = 0x02, MDB_INT = 0x03, MDB_LONG = 0x04, MDB_MONEY = 0x05, MDB_FLOAT = 0x06, MDB_DOUBLE = 0x07, MDB_DATETIME = 0x08, MDB_BINARY = 0x09, MDB_TEXT = 0x0a, MDB_OLE = 0x0b, MDB_MEMO = 0x0c, MDB_GUID = 0x0f, MDB_NUMERIC = 0x10;
const FIXED_SIZE = {
    [MDB_BYTE]: 1,
    [MDB_INT]: 2,
    [MDB_LONG]: 4,
    [MDB_FLOAT]: 4,
    [MDB_DOUBLE]: 8,
    [MDB_DATETIME]: 8,
    [MDB_MONEY]: 8
};
export class MdbReader {
    bytes;
    view;
    pageSize;
    jet4;
    pages;
    dataPagesByTdef = null;
    constructor(bytes){
        this.bytes = bytes;
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        if (bytes.length < 0x800 || !/^Standard (Jet|ACE) DB/.test(String.fromCharCode(...bytes.subarray(4, 19)))) throw new ParseError('mdb.magic', 'Not a Microsoft Jet/Access database ("Standard Jet DB" missing at offset 4)');
        const version = this.view.getUint32(0x14, true);
        const l = version === 0 ? {
            pageSize: 2048,
            jet4: false
        } : {
            pageSize: 4096,
            jet4: true
        };
        this.pageSize = l.pageSize;
        this.jet4 = l.jet4;
        this.pages = Math.floor(bytes.length / l.pageSize);
        if (this.pages < 3) throw new ParseError('mdb.short', 'The database is too short to hold a catalog');
    }
    page(n) {
        if (n < 0 || n >= this.pages) throw new ParseError('mdb.page', `Page ${n} is outside the database (${this.pages} pages)`);
        return n * this.pageSize;
    }
    check(o, n) {
        if (!(o >= 0 && o + n <= this.bytes.length)) throw new ParseError('mdb.bounds', `Damaged database: read of ${n} bytes at 0x${o.toString(16)} is outside the file`, {
            offset: o
        });
    }
    u8 = (o)=>{
        this.check(o, 1);
        return this.bytes[o];
    };
    u16 = (o)=>{
        this.check(o, 2);
        return this.view.getUint16(o, true);
    };
    u32 = (o)=>{
        this.check(o, 4);
        return this.view.getUint32(o, true);
    };
    tableDef(tdefPage) {
        const parts = [];
        let pg = tdefPage;
        for(let guard = 0; pg && guard < 64; guard++){
            const o = this.page(pg);
            if (this.u8(o) !== 0x02) throw new ParseError('mdb.tdef', `Page ${pg} is not a table definition`, {
                offset: o
            });
            parts.push(guard === 0 ? this.bytes.subarray(o, o + this.pageSize) : this.bytes.subarray(o + 8, o + this.pageSize));
            pg = this.u32(o + 4);
        }
        const total = parts.reduce((n, p)=>n + p.length, 0);
        const t = new Uint8Array(total);
        let at = 0;
        for (const p of parts){
            t.set(p, at);
            at += p.length;
        }
        const v = new DataView(t.buffer);
        const J4 = this.jet4;
        const rowCount = v.getUint32(J4 ? 16 : 12, true);
        const numCols = v.getUint16(J4 ? 45 : 25, true);
        const numRealIdx = v.getUint32(J4 ? 51 : 31, true);
        if (numRealIdx > 1000) throw new ParseError('mdb.tdef', `Implausible index count ${numRealIdx} in a table definition`);
        let p = (J4 ? 63 : 43) + numRealIdx * (J4 ? 12 : 8);
        const colSize = J4 ? 25 : 18;
        const columns = [];
        for(let i = 0; i < numCols; i++, p += colSize){
            if (p + colSize > t.length) throw new ParseError('mdb.tdef', 'Table definition is truncated');
            const type = t[p];
            const num = v.getUint16(p + (J4 ? 5 : 1), true);
            const varIndex = v.getUint16(p + (J4 ? 7 : 3), true);
            const flags = t[p + (J4 ? 15 : 13)];
            const fixedOffset = v.getUint16(p + (J4 ? 21 : 14), true);
            const len = v.getUint16(p + (J4 ? 23 : 16), true);
            columns.push({
                name: '',
                type,
                num,
                varIndex,
                fixedOffset,
                len,
                fixed: (flags & 0x01) !== 0
            });
        }
        for (const c of columns){
            if (p + 2 > t.length) throw new ParseError('mdb.tdef', 'Table definition is truncated');
            if (J4) {
                const n = v.getUint16(p, true);
                c.name = ucs2(t.subarray(p + 2, p + 2 + n));
                p += 2 + n;
            } else {
                const n = t[p];
                c.name = latin1(t.subarray(p + 1, p + 1 + n));
                p += 1 + n;
            }
        }
        return {
            columns,
            rowCount
        };
    }
    dataPages(tdefPage) {
        if (!this.dataPagesByTdef) {
            this.dataPagesByTdef = new Map();
            for(let n = 1; n < this.pages; n++){
                const o = n * this.pageSize;
                if (this.bytes[o] !== 0x01) continue;
                const owner = this.u32(o + 4);
                (this.dataPagesByTdef.get(owner) ?? this.dataPagesByTdef.set(owner, []).get(owner)).push(n);
            }
        }
        return this.dataPagesByTdef.get(tdefPage) ?? [];
    }
    rows(tdefPage) {
        const { columns } = this.tableDef(tdefPage);
        const out = [];
        const J4 = this.jet4;
        for (const pg of this.dataPages(tdefPage)){
            const o = this.page(pg);
            const n = this.u16(o + (J4 ? 12 : 8));
            const table = o + (J4 ? 14 : 10);
            for(let i = 0; i < n; i++){
                let start = this.u16(table + 2 * i);
                if (start & 0x8000) continue;
                let rowPage = o;
                let end = i === 0 ? this.pageSize : this.u16(table + 2 * (i - 1)) & 0x1fff;
                if (start & 0x4000) {
                    const ptr = o + (start & 0x1fff);
                    const r = this.u8(ptr);
                    const p2 = this.u32(ptr) >>> 8;
                    if (p2 >= this.pages) continue;
                    rowPage = p2 * this.pageSize;
                    const t2 = rowPage + (J4 ? 14 : 10);
                    start = this.u16(t2 + 2 * r);
                    end = r === 0 ? this.pageSize : this.u16(t2 + 2 * (r - 1)) & 0x1fff;
                }
                start &= 0x1fff;
                if (end <= start) continue;
                out.push(this.row(rowPage + start, rowPage + end, columns));
            }
        }
        return out;
    }
    row(start, end, columns) {
        const J4 = this.jet4;
        const b = this.bytes;
        const nCols = J4 ? this.u16(start) : this.u8(start);
        const maskLen = nCols + 7 >> 3;
        const mask = end - maskLen;
        if (mask < start + 2) throw new ParseError('mdb.row', `Damaged row at 0x${start.toString(16)}`, {
            offset: start
        });
        const has = (num)=>num < nCols && (this.u8(mask + (num >> 3)) & 1 << (num & 7)) !== 0;
        let nVar;
        const varOff = [];
        if (J4) {
            nVar = this.u16(mask - 2);
            if (mask - 4 - 2 * nVar < start) throw new ParseError('mdb.row', `Damaged row at 0x${start.toString(16)}`, {
                offset: start
            });
            for(let i = 0; i <= nVar; i++)varOff.push(this.u16(mask - 4 - 2 * i));
        } else {
            nVar = this.u8(mask - 1);
            const jumps = Math.floor((end - start - 1) / 256);
            const jt = [];
            for(let k = 0; k < jumps; k++)jt.push(this.u8(mask - 2 - k));
            let jumpIdx = 0;
            for(let i = 0; i <= nVar; i++){
                while(jumpIdx < jt.length && i === jt[jumpIdx])jumpIdx++;
                varOff.push(this.u8(mask - 2 - jt.length - i) + 256 * jumpIdx);
            }
        }
        const fixedBase = start + (J4 ? 2 : 1);
        const rec = {};
        for (const c of columns){
            if (c.type === MDB_BOOL) {
                rec[c.name] = has(c.num);
                continue;
            }
            if (!has(c.num)) {
                rec[c.name] = null;
                continue;
            }
            if (c.fixed) {
                if (fixedBase + c.fixedOffset + (FIXED_SIZE[c.type] ?? 0) > end) {
                    rec[c.name] = null;
                    continue;
                }
                rec[c.name] = this.fixedValue(c.type, fixedBase + c.fixedOffset, c.len);
                continue;
            }
            if (c.varIndex >= nVar) {
                rec[c.name] = null;
                continue;
            }
            const a = start + varOff[c.varIndex], z = start + varOff[c.varIndex + 1];
            if (z < a || z > end) {
                rec[c.name] = null;
                continue;
            }
            rec[c.name] = this.varValue(c.type, b.subarray(a, z));
        }
        return rec;
    }
    fixedValue(type, o, len) {
        const v = this.view;
        switch(type){
            case MDB_BYTE:
                return this.bytes[o];
            case MDB_INT:
                return v.getInt16(o, true);
            case MDB_LONG:
                return v.getInt32(o, true);
            case MDB_FLOAT:
                return v.getFloat32(o, true);
            case MDB_DOUBLE:
            case MDB_DATETIME:
                return v.getFloat64(o, true);
            case MDB_MONEY:
                return Number(v.getBigInt64(o, true)) / 10000;
            default:
                return len ? null : null;
        }
    }
    varValue(type, d) {
        switch(type){
            case MDB_TEXT:
                return this.jet4 ? jet4Text(d) : latin1(d);
            case MDB_MEMO:
                {
                    if (d.length < 12) return null;
                    const head = (d[0] | d[1] << 8 | d[2] << 16 | d[3] << 24) >>> 0;
                    if (!(head & 0x80000000)) return null;
                    return this.jet4 ? jet4Text(d.subarray(12)) : latin1(d.subarray(12));
                }
            default:
                return null;
        }
    }
    tables() {
        const out = new Map();
        for (const r of this.rows(2)){
            const type = typeof r.Type === 'number' ? r.Type : -1;
            const flags = typeof r.Flags === 'number' ? r.Flags : 0;
            const id = typeof r.Id === 'number' ? r.Id : -1;
            if (type === 1 && typeof r.Name === 'string' && id > 0 && (flags & 0x80000002) === 0) out.set(r.Name, id & 0x00ffffff);
        }
        return out;
    }
}
function ucs2(d) {
    let s = '';
    for(let i = 0; i + 1 < d.length; i += 2)s += String.fromCharCode(d[i] | d[i + 1] << 8);
    return s;
}
function latin1(d) {
    let s = '';
    for(let i = 0; i < d.length; i++)s += String.fromCharCode(d[i]);
    return s;
}
function jet4Text(d) {
    if (d.length >= 2 && d[0] === 0xff && d[1] === 0xfe) {
        let s = '';
        let compressed = true;
        for(let i = 2; i < d.length;){
            if (d[i] === 0) {
                compressed = !compressed;
                i++;
                continue;
            }
            if (compressed) s += String.fromCharCode(d[i++]);
            else {
                if (i + 1 >= d.length) break;
                s += String.fromCharCode(d[i] | d[i + 1] << 8);
                i += 2;
            }
        }
        return s;
    }
    return ucs2(d);
}
