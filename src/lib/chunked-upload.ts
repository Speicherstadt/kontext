/**
 * Sends a large file in pieces, one after another, so a 20 GB Outlook file needs no huge request
 * and a broken connection loses only one piece. The server answers each piece with how much it
 * has; the next piece starts there (also when it has less than we sent).
 */

export const PIECE_SIZE = 8 * 1024 * 1024;

export type SendPiece = (offset: number, piece: Blob) => Promise<{ received: number }>;

export const uploadInPieces = async (
  file: Blob,
  send: SendPiece,
  onProgress: (received: number) => void = () => {},
  start = 0,
): Promise<void> => {
  // So herum endet auch ein NaN vom Server, wie zuvor die Schleife.
  if (!(start < file.size)) return;
  const { received } = await send(start, file.slice(start, start + PIECE_SIZE));
  if (received === start) throw new Error("Hochladen hängt");
  onProgress(received);
  // Nach jedem await beginnt der Aufruf auf leerem Stack; die Kette der wartenden Aufrufe wächst
  // nur um einen je Stück (20 GB: 2 560).
  return uploadInPieces(file, send, onProgress, received);
};
