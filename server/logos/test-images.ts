/** Bilder für die Tests: nur die Köpfe, die der Server liest (image.ts). */

export const png = (width: number, height = width, size = 100): Uint8Array => {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
};

/** Ein BMP ohne Dateikopf, wie es im ICO steht: die Höhe zählt die Maske mit. */
export const bitmap = (side: number): Uint8Array => {
  const bytes = new Uint8Array(40);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 40, true);
  view.setInt32(4, side, true);
  view.setInt32(8, side * 2, true);
  return bytes;
};

export const ico = (...images: Uint8Array[]): Uint8Array => {
  const head = new Uint8Array(6 + 16 * images.length);
  const view = new DataView(head.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, images.length, true);
  images.forEach((image, index) => {
    const before = images.slice(0, index).reduce((sum, { length }) => sum + length, 0);
    view.setUint32(6 + 16 * index + 8, image.length, true);
    view.setUint32(6 + 16 * index + 12, head.length + before, true);
  });
  return new Uint8Array(Buffer.concat([head, ...images]));
};
