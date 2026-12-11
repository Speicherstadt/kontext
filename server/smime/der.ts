/**
 * Just enough DER (X.690) to read certificate extensions and OCSP answers with their exact bytes
 * (a signature is over them as they came), and to write an OCSP request. Pure.
 */

export type Node = {
  tag: number;
  /** Where the element begins (its tag), where its content begins, where it ends. */
  start: number;
  contentStart: number;
  end: number;
  bytes: Uint8Array;
};

/**
 * Die Länge des Elements bei `at` und wo sein Inhalt beginnt (X.690 §8.1.3): in der Kurzform ein
 * Oktett bis 127, in der Langform 0x80 | n und dann n Oktette, das höchstwertige zuerst. Die
 * unbestimmte Form (n = 0) gibt es in DER nicht (§10.1); mehr als vier Oktette nimmt Kontext
 * nicht an.
 */
const lengthAt = (bytes: Uint8Array, at: number): { length: number; contentStart: number } => {
  const first = bytes[at + 1]!;
  if (!(first & 0x80)) return { length: first, contentStart: at + 2 };
  const count = first & 0x7f;
  if (count === 0 || count > 4) throw new Error("DER: Länge");
  // Je Index gelesen, nicht mit subarray: Das schnitte am Ende der Bytes ab und läse dort eine
  // kürzere Länge, wo bisher keine herauskam.
  const octets = Array.from({ length: count }, (_, index) => bytes[at + 2 + index]!);
  return {
    length: octets.reduce((sum, octet) => sum * 256 + octet, 0),
    contentStart: at + 2 + count,
  };
};

export const read = (bytes: Uint8Array, at = 0): Node => {
  const { length, contentStart } = lengthAt(bytes, at);
  const end = contentStart + length;
  if (end > bytes.length) throw new Error("DER: zu kurz");
  return { tag: bytes[at]!, start: at, contentStart, end, bytes };
};

export const content = (node: Node) => node.bytes.subarray(node.contentStart, node.end);
export const whole = (node: Node) => node.bytes.subarray(node.start, node.end);

/** The elements inside a constructed one (SEQUENCE, SET, explicit tag). */
export const children = (node: Node): Node[] => {
  const found: Node[] = [];
  // Das nächste Element beginnt, wo das zuletzt gefundene endet. Eine Schleife, keine Rekursion:
  // Eine Sperrliste hat so viele Einträge, wie ihr Aussteller will.
  const next = () => found.at(-1)?.end ?? node.contentStart;
  while (next() < node.end) found.push(read(node.bytes, next()));
  return found;
};

/** The one element inside an OCTET STRING or an explicit tag. */
export const inner = (node: Node): Node => read(node.bytes, node.contentStart);

/**
 * X.690 §8.19: Der erste Subidentifier trägt die ersten zwei Teile (X * 40 + Y, §8.19.4), jeder
 * weitere Teil steht zur Basis 128 in Oktetten, von denen nur das letzte das hohe Bit nicht hat.
 * Den ersten nimmt Kontext als ein Oktett, lesend wie schreibend: Das trifft alle OIDs unter 0 und
 * 1 und unter 2 bis 2.47; darüber (wie im Beispiel {2 100 3} der Norm) wäre er länger.
 */
export const oidOf = (node: Node): string => {
  const bytes = content(node);
  const rest = bytes.subarray(1);
  const ends = Array.from(rest.keys()).filter((index) => !(rest[index]! & 0x80));
  const later = ends.map((end, nth) =>
    rest
      .subarray(nth === 0 ? 0 : ends[nth - 1]! + 1, end + 1)
      .reduce((value, byte) => value * 128 + (byte & 0x7f), 0),
  );
  return [Math.floor(bytes[0]! / 40), bytes[0]! % 40, ...later].join(".");
};

export const TAG = {
  INTEGER: 0x02,
  BIT_STRING: 0x03,
  OCTET_STRING: 0x04,
  NULL: 0x05,
  OID: 0x06,
  SEQUENCE: 0x30,
} as const;

/** Mehr Binärstellen hat keine Zahl von JavaScript (ein double reicht bis unter 2^1024). */
const MAX_BITS = 1024;

/**
 * Die Ziffern einer natürlichen Zahl zur Basis 2^`bits`, die höchstwertige zuerst, ohne führende
 * Nullen; 0 hat keine. Über alle Stellen gerechnet, die es geben kann, statt gezählt, bis nichts
 * bleibt; geteilt statt geschoben, weil `>>` bei 32 Bit endet.
 */
const digits = (value: number, bits: number): number[] =>
  Array.from({ length: Math.ceil(MAX_BITS / bits) }, (_, place) =>
    Math.floor(value / 2 ** (bits * place)),
  )
    .filter((rest) => rest > 0)
    .map((rest) => rest % 2 ** bits)
    .reverse();

/** X.690 §8.1.3, §10.1: die Kurzform bis 127, sonst die Langform, so kurz wie möglich. */
const lengthBytes = (length: number) => {
  if (length < 0x80) return [length];
  const octets = digits(length, 8);
  return [0x80 | octets.length, ...octets];
};

export const encode = (tag: number, ...parts: Uint8Array[]): Uint8Array => {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  return new Uint8Array(Buffer.concat([Uint8Array.of(tag, ...lengthBytes(length)), ...parts]));
};

/** Ein Teil zur Basis 128 (X.690 §8.19.2): das hohe Bit an jedem Oktett außer dem letzten. */
const oidPart = (part: number) => [
  ...digits(Math.floor(part / 128), 7).map((digit) => digit | 0x80),
  part & 0x7f,
];

export const encodeOid = (oid: string): Uint8Array => {
  const [first = 0, second = 0, ...rest] = oid.split(".").map(Number);
  return encode(TAG.OID, new Uint8Array([first * 40 + second, ...rest.flatMap(oidPart)]));
};
