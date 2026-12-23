// Bản local không dùng macro actionFields của nền tảng gốc: trả proxy rỗng,
// input vẫn hoạt động, giới hạn được server kiểm tra.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const FIELDS: any = new Proxy({}, { get: () => FIELDS });
