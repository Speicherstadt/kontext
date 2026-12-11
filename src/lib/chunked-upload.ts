/**
 * Sends a large file in pieces, one after another, so a 20 GB Outlook file needs no huge request
 * and a broken connection loses only one piece. The server answers each piece with how much it
 * has; the next piece starts there (also when it has less than we sent).
 */

export const PIECE_SIZE = 8 * 1024 * 1024;

export type SendPiece = (offset: number, piece: Blob) => Promise<{ received: number }>;

export const uploadInPieces = (
  file: Blob,
  send: SendPiece,
  onProgress: (received: number) => void = () => {},
  start = 0,
): Promise<void> =>
  new Promise((resolve, reject) => {
    // Jedes Stück stößt das nächste an, ohne auf dessen Ende zu warten: So hält kein Stück einen
    // wartenden Aufruf fest, wie bei der Schleife zuvor. Die Promise endet beim letzten Stück.
    const sendFrom = (offset: number): void => {
      // So herum endet auch ein NaN vom Server, wie zuvor die Schleife.
      if (offset < file.size) {
        send(offset, file.slice(offset, offset + PIECE_SIZE))
          .then(({ received }) => {
            if (received === offset) throw new Error("Hochladen hängt");
            onProgress(received);
            sendFrom(received);
          })
          .catch(reject);
      } else resolve();
    };
    sendFrom(start);
  });
