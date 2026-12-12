import { describe, expect, it } from "vitest";
import { PIECE_SIZE, uploadInPieces } from "./chunked-upload";

describe("uploadInPieces", () => {
  it("sends the file piece by piece and reports progress", async () => {
    const file = new Blob([new Uint8Array(PIECE_SIZE * 2 + 5)]);
    const sent: [number, number][] = [];
    const progress: number[] = [];
    await uploadInPieces(
      file,
      async (offset, piece) => {
        sent.push([offset, piece.size]);
        return { received: offset + piece.size };
      },
      (received) => progress.push(received),
    );
    expect(sent).toEqual([
      [0, PIECE_SIZE],
      [PIECE_SIZE, PIECE_SIZE],
      [PIECE_SIZE * 2, 5],
    ]);
    expect(progress.at(-1)).toBe(file.size);
  });

  it("goes on where the server stands", async () => {
    const file = new Blob([new Uint8Array(PIECE_SIZE + 10)]);
    const offsets: number[] = [];
    let first = true;
    await uploadInPieces(file, async (offset, piece) => {
      offsets.push(offset);
      if (first) {
        first = false;
        return { received: 3 };
      }
      return { received: offset + piece.size };
    });
    expect(offsets).toEqual([0, 3, PIECE_SIZE + 3]);
  });

  it("starts at the given offset when an upload is taken up again", async () => {
    const file = new Blob([new Uint8Array(PIECE_SIZE + 10)]);
    const offsets: number[] = [];
    await uploadInPieces(
      file,
      async (offset, piece) => {
        offsets.push(offset);
        return { received: offset + piece.size };
      },
      undefined,
      PIECE_SIZE,
    );
    expect(offsets).toEqual([PIECE_SIZE]);
  });

  it("keeps no waiting call per piece: done a few ticks after the last piece, however many", async () => {
    // Der Server darf weniger annehmen als gesendet; hier je Stück ein Byte, also 2 000 Stücke.
    // Hält jedes Stück einen wartenden Aufruf fest, löst sich die Kette am Ende Takt für Takt
    // auf (mindestens einer je Stück) und belegt bis dahin Speicher je Stück.
    const file = new Blob([new Uint8Array(2_000)]);
    let lastPiece = false;
    let finished = false;
    const upload = uploadInPieces(
      file,
      async (offset) => ({ received: offset + 1 }),
      (received) => {
        lastPiece = received === file.size;
      },
    ).then(() => {
      finished = true;
    });
    let ticks = 0;
    while (!finished && ticks < 10_000) {
      await Promise.resolve();
      if (lastPiece) ticks += 1;
    }
    await upload;
    expect(ticks).toBeLessThan(20);
  });

  it("reports what the server has before it sends the next piece", async () => {
    const file = new Blob([new Uint8Array(PIECE_SIZE + 5)]);
    const events: string[] = [];
    await uploadInPieces(
      file,
      async (offset, piece) => {
        events.push(`send ${offset}`);
        return { received: offset + piece.size };
      },
      (received) => events.push(`progress ${received}`),
    );
    expect(events).toEqual([
      "send 0",
      `progress ${PIECE_SIZE}`,
      `send ${PIECE_SIZE}`,
      `progress ${PIECE_SIZE + 5}`,
    ]);
  });

  it("ends without another piece when the server answers with no number, as the loop on main did", async () => {
    const file = new Blob([new Uint8Array(10)]);
    const offsets: number[] = [];
    const progress: number[] = [];
    await uploadInPieces(
      file,
      async (offset) => {
        offsets.push(offset);
        if (offsets.length > 3) throw new Error("sendet immer weiter");
        return { received: Number.NaN };
      },
      (received) => progress.push(received),
    );
    expect(offsets).toEqual([0]);
    expect(progress).toEqual([Number.NaN]);
  });

  it("stops when nothing arrives", async () => {
    await expect(uploadInPieces(new Blob(["abc"]), async () => ({ received: 0 }))).rejects.toThrow(
      "hängt",
    );
  });
});
