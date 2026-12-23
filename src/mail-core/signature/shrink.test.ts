import { afterEach, describe, expect, it, vi } from "vitest";
import { shrinkDataUri, shrinkPicture } from "./shrink";

type Drawn = { type: string; width: number; height: number };

/**
 * jsdom zeichnet nicht: ein Bild dieser Größe und eine Zeichenfläche, die so viele Bytes liefert,
 * wie `sizeOf` sagt. `alpha` ist die Deckkraft jedes Pixels.
 */
const drawing = (
  natural: { width: number; height: number },
  sizeOf: (drawn: Drawn) => number,
  alpha = 255,
) => {
  const close = vi.fn();
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({ ...natural, close })),
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
    getImageData: () => ({ data: new Uint8ClampedArray([9, 9, 9, 255, 9, 9, 9, alpha]) }),
  } as never);
  const drawn: Drawn[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    this: HTMLCanvasElement,
    done,
    type = "image/png",
  ) {
    const attempt = { type, width: this.width, height: this.height };
    drawn.push(attempt);
    done(new Blob([new Uint8Array(sizeOf(attempt))], { type }));
  });
  return { drawn, close };
};

const file = (type: string, size: number) => new Blob([new Uint8Array(size)], { type });
const typeOf = (uri: string) => /^data:([^;]+);/.exec(uri)?.[1];

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("shrinkPicture", () => {
  it("lässt ein kleines Bild, wie es ist", async () => {
    const { drawn, close } = drawing({ width: 200, height: 100 }, () => 1);
    const { uri, width } = await shrinkPicture(new Blob(["abc"], { type: "image/png" }));
    expect({ uri, width }).toEqual({ uri: "data:image/png;base64,YWJj", width: 200 });
    expect(drawn).toEqual([]);
    expect(close).toHaveBeenCalled();
  });

  it("zeichnet schmaler, bis es unter 40 KB liegt", async () => {
    const { drawn } = drawing({ width: 1200, height: 600 }, ({ width }) => width * 200);
    const { uri, width } = await shrinkPicture(file("image/png", 500_000), 132);
    expect(width).toBe(132);
    expect(typeOf(uri)).toBe("image/png");
    expect(drawn).toEqual([
      { type: "image/png", width: 264, height: 132 },
      { type: "image/png", width: 198, height: 99 },
    ]);
  });

  it("macht aus einem PNG, das nie klein genug wird, ein JPEG", async () => {
    const { drawn } = drawing({ width: 1200, height: 600 }, ({ type }) =>
      type === "image/jpeg" ? 20_000 : 90_000,
    );
    const { uri } = await shrinkPicture(file("image/png", 500_000), 132);
    expect(typeOf(uri)).toBe("image/jpeg");
    expect(drawn.map(({ type, width }) => [type, width])).toEqual([
      ["image/png", 264],
      ["image/png", 198],
      ["image/png", 132],
      ["image/jpeg", 264],
    ]);
  });

  it("behält die Durchsichtigkeit, auch wenn es dann größer bleibt", async () => {
    const { drawn } = drawing({ width: 1200, height: 600 }, () => 90_000, 254);
    const { uri } = await shrinkPicture(file("image/png", 500_000), 132);
    expect(typeOf(uri)).toBe("image/png");
    expect(drawn.at(-1)).toEqual({ type: "image/png", width: 132, height: 66 });
  });
});

describe("shrinkDataUri", () => {
  it("liest Medientyp und Daten, auch mit Umbrüchen darin", async () => {
    const { drawn } = drawing({ width: 100, height: 50 }, () => 1);
    expect(await shrinkDataUri("data:image/GIF;base64,YW\r\nJj", 50)).toEqual({
      uri: "data:image/gif;base64,YWJj",
      width: 50,
    });
    expect(drawn).toEqual([]);
  });
});
