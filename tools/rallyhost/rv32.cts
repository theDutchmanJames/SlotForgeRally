'use strict';
// A small RISC-V machine (RV32I, 8 MB, no devices), so the host test of the sketch can run on a computer without a desktop C++ compiler: the ESP32 board
// package of the Arduino IDE brings a RISC-V compiler, and run.cts builds test.cpp with it for this machine. ecall 1 prints the character in a0, ecall 0 ends
// with a0. The test's own code has no other needs. (CI has g++ and runs the test directly.)
const MEM = 8 << 20;

// the loadable parts of a little-endian ELF32 file -> [memory, entry]
function load(elf: Buffer): [ArrayBuffer, number] {
  const mem = new ArrayBuffer(MEM),
    u8 = new Uint8Array(mem),
    phoff = elf.readUInt32LE(28),
    phsize = elf.readUInt16LE(42),
    phnum = elf.readUInt16LE(44);
  for (let i = 0; i < phnum; i++) {
    const p = phoff + i * phsize;
    if (elf.readUInt32LE(p) !== 1) continue;
    const off = elf.readUInt32LE(p + 4),
      to = elf.readUInt32LE(p + 8),
      n = elf.readUInt32LE(p + 16);
    if (to + elf.readUInt32LE(p + 20) > MEM) throw new Error('the program does not fit');
    u8.set(elf.subarray(off, off + n), to);
  }
  return [mem, elf.readUInt32LE(24)];
}

function run(elf: Buffer, print: (s: string) => void): number {
  const [mem, entry] = load(elf),
    v = new DataView(mem),
    u8 = new Uint8Array(mem),
    code = new Int32Array(mem),
    x = new Int32Array(32);
  let pc = entry,
    text = '';
  for (;;) {
    const w = code[pc >>> 2],
      op = w & 127,
      rd = (w >>> 7) & 31,
      f3 = (w >>> 12) & 7,
      a = x[(w >>> 15) & 31],
      b = x[(w >>> 20) & 31];
    let next = pc + 4,
      r = 0,
      write = true;
    switch (op) {
      case 0x13: // op-imm
      case 0x33: {
        // op
        const imm = op === 0x13,
          y = imm ? w >> 20 : b,
          alt = (w & 0x40000000) !== 0;
        if (!imm && w >>> 25 && w >>> 25 !== 32) throw new Error('not RV32I at ' + pc.toString(16));
        if (f3 === 0) r = alt && !imm ? a - y : a + y;
        else if (f3 === 1) r = a << (y & 31);
        else if (f3 === 2) r = a < y ? 1 : 0;
        else if (f3 === 3) r = a >>> 0 < y >>> 0 ? 1 : 0;
        else if (f3 === 4) r = a ^ y;
        else if (f3 === 5) r = alt ? a >> (y & 31) : a >>> (y & 31);
        else if (f3 === 6) r = a | y;
        else r = a & y;
        break;
      }
      case 0x03: {
        const at = (a + (w >> 20)) >>> 0;
        if (f3 === 0) r = v.getInt8(at);
        else if (f3 === 1) r = v.getInt16(at, true);
        else if (f3 === 2) r = v.getInt32(at, true);
        else if (f3 === 4) r = u8[at];
        else r = v.getUint16(at, true);
        break;
      }
      case 0x23: {
        const at = (a + (((w >> 25) << 5) | rd)) >>> 0;
        if (f3 === 0) v.setInt8(at, b);
        else if (f3 === 1) v.setInt16(at, b, true);
        else v.setInt32(at, b, true);
        write = false;
        break;
      }
      case 0x63: {
        const yes =
          f3 === 0
            ? a === b
            : f3 === 1
              ? a !== b
              : f3 === 4
                ? a < b
                : f3 === 5
                  ? a >= b
                  : f3 === 6
                    ? a >>> 0 < b >>> 0
                    : a >>> 0 >= b >>> 0;
        if (yes) next = pc + (((w >> 31) << 12) | ((w & 0x80) << 4) | ((w >>> 20) & 0x7e0) | ((w >>> 7) & 0x1e));
        write = false;
        break;
      }
      case 0x37:
        r = w & 0xfffff000;
        break;
      case 0x17:
        r = pc + (w & 0xfffff000);
        break;
      case 0x6f:
        r = next;
        next = pc + (((w >> 31) << 20) | (w & 0xff000) | ((w >>> 9) & 0x800) | ((w >>> 20) & 0x7fe));
        break;
      case 0x67:
        r = next;
        next = (a + (w >> 20)) & ~1;
        break;
      case 0x73:
        if (x[17] === 0) {
          if (text) print(text);
          return x[10];
        }
        text += String.fromCharCode(x[10]);
        if (x[10] === 10) {
          print(text);
          text = '';
        }
        write = false;
        break;
      case 0x0f: // fence
        write = false;
        break;
      default:
        throw new Error(`no such instruction ${(w >>> 0).toString(16)} at ${pc.toString(16)}`);
    }
    if (write && rd) x[rd] = r;
    pc = next;
  }
}
module.exports = { run };
