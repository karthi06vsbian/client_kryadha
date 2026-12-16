import sharp from "sharp";

export const photoLimit = 50_000;

export async function compressPhoto(input: Buffer): Promise<Buffer> {
  try {
    const source = sharp(input, {
      limitInputPixels: 50_000_000,
      failOn: "warning",
    });
    const meta = await source.metadata();
    if (meta.format !== "jpeg" && meta.format !== "png") throw Error();
    const base = await source
      .rotate()
      .resize(512, 512, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    // Keep the aspect ratio. Reduce resolution only if the image is too detailed.
    for (const [edge, quality] of [
      [512, 88],
      [512, 78],
      [448, 74],
      [384, 70],
      [320, 65],
      [256, 60],
      [192, 55],
      [128, 50],
    ]) {
      const result = await sharp(base)
        .resize(edge, edge, { fit: "inside", withoutEnlargement: true })
        .webp({ quality, alphaQuality: quality })
        .toBuffer();
      if (result.length <= photoLimit) return result;
    }
  } catch {
    throw Object.assign(
      Error("Choose a valid JPG or PNG up to 50 megapixels."),
      { status: 400 },
    );
  }
  throw Object.assign(
    Error("Could not compress this photo to 50 KB. Choose a smaller image."),
    { status: 400 },
  );
}
