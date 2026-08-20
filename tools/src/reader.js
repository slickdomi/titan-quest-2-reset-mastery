'use strict';

// Environment-agnostic binary reader (works in Node and browsers alike):
// operates on a plain Uint8Array via DataView, no Node `Buffer` API used.
class Reader {
  constructor(bytes) {
    this.buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    this.view = new DataView(this.buf.buffer, this.buf.byteOffset, this.buf.byteLength);
    this.off = 0;
  }
  remaining() { return this.buf.length - this.off; }
  u8() { const v = this.view.getUint8(this.off); this.off += 1; return v; }
  i8() { const v = this.view.getInt8(this.off); this.off += 1; return v; }
  u16() { const v = this.view.getUint16(this.off, true); this.off += 2; return v; }
  i16() { const v = this.view.getInt16(this.off, true); this.off += 2; return v; }
  u32() { const v = this.view.getUint32(this.off, true); this.off += 4; return v; }
  i32() { const v = this.view.getInt32(this.off, true); this.off += 4; return v; }
  u64() { const v = this.view.getBigUint64(this.off, true); this.off += 8; return v; }
  i64() { const v = this.view.getBigInt64(this.off, true); this.off += 8; return v; }
  f32() { const v = this.view.getFloat32(this.off, true); this.off += 4; return v; }
  f64() { const v = this.view.getFloat64(this.off, true); this.off += 8; return v; }
  bytes(n) {
    if (n < 0 || this.off + n > this.buf.length) {
      throw new RangeError(`Reader.bytes: out of range (off=${this.off}, n=${n}, len=${this.buf.length})`);
    }
    const v = this.buf.subarray(this.off, this.off + n);
    this.off += n;
    return v;
  }
  guid() { return this.bytes(16); }

  // UE FString: int32 length. Positive => single-byte-per-char (this
  // format's ASCII/latin1-ish strings), len includes null terminator.
  // Negative => UTF-16LE, -len = char count (includes null terminator).
  fstring() {
    const len = this.i32();
    if (len === 0) return '';
    if (len > 0) {
      const raw = this.bytes(len);
      let end = raw.length;
      while (end > 0 && raw[end - 1] === 0) end--;
      let s = '';
      for (let i = 0; i < end; i++) s += String.fromCharCode(raw[i]);
      return s;
    } else {
      const charCount = -len;
      const raw = this.bytes(charCount * 2);
      let end = raw.length;
      while (end >= 2 && raw[end - 1] === 0 && raw[end - 2] === 0) end -= 2;
      let s = '';
      for (let i = 0; i < end; i += 2) s += String.fromCharCode(raw[i] | (raw[i + 1] << 8));
      return s;
    }
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { Reader };
}
