// Local client: gọi server Node tại localhost qua POST /actions.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ApiResponse<_T, _K> = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ApiRequest<_T, _K> = any;

async function callAction(action: string, args: unknown): Promise<unknown> {
  const res = await fetch("/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, args: args ?? {} }),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; data?: unknown; message?: string };
  if (!res.ok || data.ok === false) {
    throw new Error(data.message || `Máy chủ local trả lỗi HTTP ${res.status}. Kiểm tra cửa sổ server còn chạy không.`);
  }
  return data.data;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const api: any = new Proxy({}, {
  get: (_t, prop) => (args: unknown) => callAction(String(prop), args),
});
