// Minimal baseline TIFF writer (uncompressed 8-bit RGB with resolution tags) for journal submissions.

export function encodeTIFF(rgba: Uint8ClampedArray, width: number, height: number, dpi: number): Uint8Array {
  const pixelBytes = width * height * 3;
  const entries = 12;
  const ifdOffset = 8;
  const ifdSize = 2 + entries * 12 + 4;
  const bpsOffset = ifdOffset + ifdSize;          // 3 × SHORT bits per sample
  const resOffset = bpsOffset + 6;                // 2 × RATIONAL (x, y resolution)
  const dataOffset = resOffset + 16;
  const buf = new ArrayBuffer(dataOffset + pixelBytes);
  const v = new DataView(buf);
  const u8 = new Uint8Array(buf);
  v.setUint16(0, 0x4949); v.setUint16(2, 42, true); v.setUint32(4, ifdOffset, true); // little endian "II*\0"
  let p = ifdOffset;
  v.setUint16(p, entries, true); p += 2;
  const tag = (id: number, type: number, count: number, value: number) => {
    v.setUint16(p, id, true); v.setUint16(p + 2, type, true); v.setUint32(p + 4, count, true);
    if (type === 3 && count === 1) v.setUint16(p + 8, value, true); else v.setUint32(p + 8, value, true);
    p += 12;
  };
  tag(256, 4, 1, width);            // ImageWidth
  tag(257, 4, 1, height);           // ImageLength
  tag(258, 3, 3, bpsOffset);        // BitsPerSample -> 8,8,8
  tag(259, 3, 1, 1);                // Compression: none
  tag(262, 3, 1, 2);                // Photometric: RGB
  tag(273, 4, 1, dataOffset);       // StripOffsets
  tag(277, 3, 1, 3);                // SamplesPerPixel
  tag(278, 4, 1, height);           // RowsPerStrip
  tag(279, 4, 1, pixelBytes);       // StripByteCounts
  tag(282, 5, 1, resOffset);        // XResolution
  tag(283, 5, 1, resOffset + 8);    // YResolution
  tag(296, 3, 1, 2);                // ResolutionUnit: inch
  v.setUint32(p, 0, true);          // no next IFD
  v.setUint16(bpsOffset, 8, true); v.setUint16(bpsOffset + 2, 8, true); v.setUint16(bpsOffset + 4, 8, true);
  v.setUint32(resOffset, dpi, true); v.setUint32(resOffset + 4, 1, true);
  v.setUint32(resOffset + 8, dpi, true); v.setUint32(resOffset + 12, 1, true);
  let o = dataOffset;
  for (let i = 0; i < width * height; i++) { u8[o++] = rgba[i * 4]; u8[o++] = rgba[i * 4 + 1]; u8[o++] = rgba[i * 4 + 2]; }
  return u8;
}
