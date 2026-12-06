export async function adminRepresentativeImagePreview(file: File): Promise<Blob> {
  if (file.type !== "image/heic" && file.type !== "image/heif") return file;

  const { heicTo } = await import("heic-to/csp");
  return heicTo({ blob: file, type: "image/jpeg", quality: 0.75 });
}
