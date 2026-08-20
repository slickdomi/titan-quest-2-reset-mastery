'use strict';

// Environment-agnostic binary writer (works in Node and browsers alike):
// accumulates Uint8Array chunks, no Node `Buffer` API used.
class Writer {
  constructor() {
    this.chunks = [];
    this.length = 0;
  }
  _push(u8) { this.chunks.push(u8); this.length += u8.length; }
  _fixed(n, fn) {
    const b = new Uint8Array(n);
    fn(new DataView(b.buffer));
    this._push(b);
  }

  u8(v) { this._fixed(1, dv => dv.setUint8(0, v)); }
  i8(v) { this._fixed(1, dv => dv.setInt8(0, v)); }
  u16(v) { this._fixed(2, dv => dv.setUint16(0, v, true)); }
  i16(v) { this._fixed(2, dv => dv.setInt16(0, v, true)); }
  u32(v) { this._fixed(4, dv => dv.setUint32(0, v, true)); }
  i32(v) { this._fixed(4, dv => dv.setInt32(0, v, true)); }
  u64(v) { this._fixed(8, dv => dv.setBigUint64(0, BigInt(v), true)); }
  i64(v) { this._fixed(8, dv => dv.setBigInt64(0, BigInt(v), true)); }
  f32(v) { this._fixed(4, dv => dv.setFloat32(0, v, true)); }
  f64(v) { this._fixed(8, dv => dv.setFloat64(0, v, true)); }
  bytes(u8) { this._push(u8 instanceof Uint8Array ? u8 : new Uint8Array(u8)); }
  guid(u8) { this.bytes(u8); }

  // mode: 'ascii' (default) or 'utf16'. Empty string -> length 1, a lone
  // null terminator byte (this format's convention: length always includes
  // the null terminator, so a truly empty string is never length 0).
  fstring(str, mode) {
    if (str === '' || str === null || str === undefined) {
      this.i32(1);
      this.u8(0);
      return;
    }
    if (mode === 'utf16') {
      const s = str + '\0';
      const body = new Uint8Array(s.length * 2);
      const dv = new DataView(body.buffer);
      for (let i = 0; i < s.length; i++) dv.setUint16(i * 2, s.charCodeAt(i), true);
      this.i32(-(body.length / 2));
      this._push(body);
    } else {
      const s = str + '\0';
      const body = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) body[i] = s.charCodeAt(i) & 0xff;
      this.i32(body.length);
      this._push(body);
    }
  }

  toBuffer() {
    const out = new Uint8Array(this.length);
    let off = 0;
    for (const c of this.chunks) { out.set(c, off); off += c.length; }
    return out;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { Writer };
}
