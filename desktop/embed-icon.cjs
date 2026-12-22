// Nhúng icon + thông tin version vào StudyApp.exe (Windows) bằng resedit
// thuần JS — không cần Wine/rcedit. Chạy sau electron-builder --win dir:
//   node embed-icon.cjs dist/win-unpacked/StudyApp.exe assets/icon.ico 1.4.4
const fs = require("node:fs");
const ResEdit = require("resedit");

const [exePath, iconPath, version = "1.4.4"] = process.argv.slice(2);
if (!exePath || !iconPath) {
  console.error("Cách dùng: node embed-icon.cjs <StudyApp.exe> <icon.ico> [version]");
  process.exit(1);
}

const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(exe);

// Icon: thay mọi icon group có sẵn (Electron mặc định 1 group).
const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(iconPath));
const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
if (!groups.length) throw new Error("Không thấy icon group nào trong exe");
for (const group of groups) {
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries, group.id, group.lang, iconFile.icons.map((i) => i.data));
}

// Version info: tên app/publisher/version hiện trong Properties/Control Panel.
const [major, minor, patch] = version.split(".").map((n) => parseInt(n, 10) || 0);
for (const vi of ResEdit.Resource.VersionInfo.fromEntries(res.entries)) {
  vi.setFileVersion(major, minor, patch, 0, 1033);
  vi.setProductVersion(major, minor, patch, 0, 1033);
  vi.setStringValues({ lang: 1033, codepage: 1200 }, {
    CompanyName: "Wyz1710",
    FileDescription: "StudyApp - app hoc tap desktop",
    FileVersion: version,
    InternalName: "StudyApp",
    LegalCopyright: "Wyz1710",
    OriginalFilename: "StudyApp.exe",
    ProductName: "StudyApp",
    ProductVersion: version,
  });
  vi.outputToResourceEntries(res.entries);
}

res.outputResource(exe);
fs.writeFileSync(exePath, Buffer.from(exe.generate()));
console.log(`Đã nhúng icon + version ${version} vào ${exePath}`);
