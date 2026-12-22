; StudyApp — trình cài đặt Windows (NSIS, per-user, không cần quyền admin).
; Cài vào %LOCALAPPDATA%\Programs\StudyApp, tạo shortcut Start Menu (Windows
; Search tìm thấy "StudyApp") + Desktop (tùy chọn), đăng ký trong
; Control Panel / Settings > Apps với uninstaller thật.
; Gỡ cài đặt mặc định GIỮ dữ liệu học ở %APPDATA%\StudyApp (hỏi khi gỡ
; bằng giao diện; gỡ im lặng /S luôn giữ).
;
; Build (trên Linux cũng được, chỉ cần makensis):
;   makensis -DVERSION=1.3.0 -DAPP_DIR=<win-unpacked> \
;     -DOUT_FILE=StudyApp-Setup-v1.3.0.exe -DESTIMATED_SIZE_KB=<kb> installer.nsi

Unicode True
RequestExecutionLevel user
SetCompressor /SOLID lzma

!ifndef VERSION
  !define VERSION "1.3.0"
!endif
!ifndef APP_DIR
  !define APP_DIR "dist\win-unpacked"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "StudyApp-Setup-v${VERSION}.exe"
!endif
!ifndef ESTIMATED_SIZE_KB
  !define ESTIMATED_SIZE_KB 300000
!endif

!define APP_NAME "StudyApp"
!define PUBLISHER "Wyz1710"
!define REG_KEY "Software\StudyApp"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\StudyApp"

Name "${APP_NAME} ${VERSION}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\StudyApp"
InstallDirRegKey HKCU "${REG_KEY}" "InstallLocation"
BrandingText "StudyApp ${VERSION}"

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "StudyApp"
VIAddVersionKey "FileDescription" "StudyApp Setup — app học tập desktop"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "${PUBLISHER}"
VIAddVersionKey "LegalCopyright" "${PUBLISHER}"

!include "MUI2.nsh"
!include "LogicLib.nsh"

!define MUI_ICON "assets\icon.ico"
!define MUI_UNICON "assets\icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\StudyApp.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Mở StudyApp ngay"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH

!insertmacro MUI_LANGUAGE "English"

; Nếu StudyApp đang chạy: giao diện thì nhắc đóng (Thử lại/Hủy),
; im lặng (nâng cấp tự động) thì đóng app để ghi đè file được.
Function CheckAppRunning
  retry:
  nsExec::ExecToStack 'cmd.exe /c tasklist /FI "IMAGENAME eq StudyApp.exe" /NH | find /I "StudyApp.exe"'
  Pop $0
  Pop $1
  ${If} $0 == 0
    ${If} ${Silent}
      nsExec::ExecToLog 'taskkill /IM StudyApp.exe /F'
      Sleep 800
    ${Else}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION \
        "StudyApp đang chạy. Hãy đóng app rồi bấm Retry (Thử lại) để tiếp tục cài đặt." \
        IDRETRY retry
      Abort "Đã hủy cài đặt vì StudyApp đang chạy."
    ${EndIf}
  ${EndIf}
FunctionEnd

Function .onInit
  SetShellVarContext current
  ; Nâng cấp: cài đè đúng thư mục cũ (giữ shortcut + dữ liệu).
  ReadRegStr $0 HKCU "${REG_KEY}" "InstallLocation"
  ${If} $0 != ""
    StrCpy $INSTDIR $0
  ${EndIf}
  Call CheckAppRunning
FunctionEnd

Section "StudyApp (bắt buộc)" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"
  File /r "${APP_DIR}\*.*"
  File "assets\icon.ico"

  ; Marker để app biết mình là bản cài đặt (tự cập nhật qua Setup).
  FileOpen $0 "$INSTDIR\installed.json" w
  FileWrite $0 '{"installed":true,"version":"${VERSION}"}'
  FileClose $0

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  ; Shortcut Start Menu — Windows Search tìm thấy "StudyApp".
  CreateDirectory "$SMPROGRAMS\StudyApp"
  CreateShortCut "$SMPROGRAMS\StudyApp\StudyApp.lnk" \
    "$INSTDIR\StudyApp.exe" "" "$INSTDIR\icon.ico" 0
  CreateShortCut "$SMPROGRAMS\StudyApp\Gỡ cài đặt StudyApp.lnk" \
    "$INSTDIR\Uninstall.exe" "" "$INSTDIR\icon.ico" 0

  ; Đăng ký Add/Remove Programs (Control Panel / Settings > Apps).
  WriteRegStr HKCU "${REG_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REG_KEY}" "Version" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "StudyApp"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "EstimatedSize" ${ESTIMATED_SIZE_KB}
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
  WriteRegStr HKCU "${UNINSTALL_KEY}" "URLInfoAbout" "https://github.com/Wyz1710/StudyApp"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "HelpLink" "https://github.com/Wyz1710/StudyApp/releases"

  ; Nâng cấp im lặng (tự cập nhật): mở lại app sau khi cài xong.
  ${If} ${Silent}
    Exec '"$INSTDIR\StudyApp.exe"'
  ${EndIf}
SectionEnd

Section "Shortcut ngoài Desktop" SecDesktop
  CreateShortCut "$DESKTOP\StudyApp.lnk" \
    "$INSTDIR\StudyApp.exe" "" "$INSTDIR\icon.ico" 0
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecMain} "Cài StudyApp, shortcut Start Menu và mục gỡ cài đặt trong Control Panel."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "Tạo thêm shortcut StudyApp ngoài màn hình Desktop."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Function un.onInit
  SetShellVarContext current
  ; Đang chạy thì nhắc đóng / im lặng thì đóng luôn.
  retry:
  nsExec::ExecToStack 'cmd.exe /c tasklist /FI "IMAGENAME eq StudyApp.exe" /NH | find /I "StudyApp.exe"'
  Pop $0
  Pop $1
  ${If} $0 == 0
    ${If} ${Silent}
      nsExec::ExecToLog 'taskkill /IM StudyApp.exe /F'
      Sleep 800
    ${Else}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION \
        "StudyApp đang chạy. Hãy đóng app rồi bấm Retry (Thử lại) để gỡ cài đặt." \
        IDRETRY retry
      Abort "Đã hủy gỡ cài đặt vì StudyApp đang chạy."
    ${EndIf}
  ${EndIf}
FunctionEnd

Section "Uninstall"
  Delete "$SMPROGRAMS\StudyApp\StudyApp.lnk"
  Delete "$SMPROGRAMS\StudyApp\Gỡ cài đặt StudyApp.lnk"
  RMDir "$SMPROGRAMS\StudyApp"
  Delete "$DESKTOP\StudyApp.lnk"

  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  DeleteRegKey HKCU "${REG_KEY}"

  RMDir /r /REBOOTOK "$INSTDIR"

  ; Dữ liệu học: mặc định GIỮ. Chỉ xóa khi người dùng chọn No ở hộp hỏi;
  ; gỡ im lặng luôn giữ.
  ${IfNot} ${Silent}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON1 \
      "Giữ lại dữ liệu học của bạn (môn học, tài liệu, flashcard) trong thư mục %APPDATA%\StudyApp?$\n$\nChọn Yes để giữ (khuyên dùng — cài lại là học tiếp được). Chọn No để xóa sạch dữ liệu." \
      IDYES keep_data
    RMDir /r "$APPDATA\StudyApp"
    keep_data:
  ${EndIf}
SectionEnd
