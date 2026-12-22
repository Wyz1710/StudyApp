// Bản local: trình duyệt tự hiển thị PDF gốc từ server localhost.
export function PdfViewer({ src, ariaLabel }: {
  src: string; ariaLabel?: string;
  labels?: Record<string, unknown>;
}) {
  return (
    <iframe src={src} title={ariaLabel ?? "PDF"}
      className="h-[65dvh] w-full rounded-md border border-[var(--border)] bg-white" />
  );
}
