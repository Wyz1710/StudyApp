; StudyApp — trình cài đặt Windows (NSIS, per-user, không cần quyền admin).
; Cài vào %LOCALAPPDATA%\Programs\StudyApp, tạo shortcut Start Menu (Windows
; Search tìm thấy "StudyApp") + Desktop (tùy chọn), đăng ký trong
; Control Panel / Settings > Apps với uninstaller thật.
; Gỡ cài đặt mặc định GIỮ dữ liệu học ở %APPDATA%\StudyApp (hỏi khi gỡ
; bằng giao diện; gỡ im lặng /S luôn giữ).
;
; Build (trên Linux cũng được, chỉ cần makensis):
;   makensis -DVERSION=1.5.0 -DAPP_DIR=<win-unpacked> \
;     -DOUT_FILE=StudyApp-Setup-v1.5.0.exe -DESTIMATED_SIZE_KB=<kb> installer.nsi

Unicode True
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64

!ifndef VERSION
  !define VERSION "1.5.0"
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

; Nhật ký cập nhật dùng chung với app: %APPDATA%\StudyApp\update.log
; (main process và server cũng ghi vào đây, để truy vết khi cập nhật lỗi).
Function LogUpdate
  Pop $9
  CreateDirectory "$APPDATA\StudyApp"
  ClearErrors
  FileOpen $8 "$APPDATA\StudyApp\update.log" a
  IfErrors log_done
  FileSeek $8 0 END
  FileWrite $8 "[installer v${VERSION}] $9$\r$\n"
  FileClose $8
  log_done:
FunctionEnd

; Chờ StudyApp thoát HẲN trước khi ghi đè file (bản cũ chỉ taskkill rồi
; Sleep 800ms: tiến trình con/server còn giữ file thì ghi đè hỏng im lặng).
; Im lặng (nâng cấp tự động): đóng app rồi chờ tối đa ~30 giây.
; Giao diện: chờ ~6 giây (app tự đóng khi cập nhật từ portable) rồi mới
; nhắc người dùng đóng app (Retry/Hủy).
Function CheckAppRunning
  StrCpy $R0 0
  StrCpy $R1 0
  ${If} ${Silent}
    StrCpy $R2 60
  ${Else}
    StrCpy $R2 12
  ${EndIf}
  wait_loop:
  nsExec::ExecToStack 'cmd.exe /c tasklist /FI "IMAGENAME eq StudyApp.exe" /NH | find /I "StudyApp.exe"'
  Pop $0
  Pop $1
  ${If} $0 != 0
    Push "StudyApp không còn chạy, bắt đầu cài vào $INSTDIR."
    Call LogUpdate
    Return
  ${EndIf}
  ${If} ${Silent}
  ${AndIf} $R1 == 0
    Push "Chế độ im lặng: đóng StudyApp đang chạy để nâng cấp."
    Call LogUpdate
    nsExec::ExecToLog 'taskkill /IM StudyApp.exe /F'
    StrCpy $R1 1
  ${EndIf}
  ${If} $R0 >= $R2
    ${If} ${Silent}
      Push "THẤT BẠI: StudyApp vẫn đang chạy sau 30 giây, hủy cài đặt."
      Call LogUpdate
      Abort "StudyApp vẫn đang chạy nên không cập nhật được. Hãy đóng app rồi chạy lại bộ cài."
    ${Else}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION \
        "StudyApp đang chạy. Hãy đóng app rồi bấm Retry (Thử lại) để tiếp tục cài đặt." \
        IDRETRY retry_wait
      Push "Người dùng hủy cài đặt vì StudyApp đang chạy."
      Call LogUpdate
      Abort "Đã hủy cài đặt vì StudyApp đang chạy."
      retry_wait:
      StrCpy $R0 0
      Goto wait_loop
    ${EndIf}
  ${EndIf}
  Sleep 500
  IntOp $R0 $R0 + 1
  Goto wait_loop
FunctionEnd

Function .onInit
  SetShellVarContext current
  ; Nâng cấp: cài đè đúng thư mục cũ (giữ shortcut + dữ liệu).
  ReadRegStr $0 HKCU "${REG_KEY}" "InstallLocation"
  ${If} $0 != ""
    StrCpy $INSTDIR $0
  ${EndIf}
  ${If} ${Silent}
    Push "Bắt đầu cài đặt im lặng (nâng cấp tự động) vào $INSTDIR."
  ${Else}
    Push "Bắt đầu cài đặt giao diện vào $INSTDIR."
  ${EndIf}
  Call LogUpdate
  Call CheckAppRunning
FunctionEnd

Function .onInstSuccess
  Push "Cài đặt thành công v${VERSION} tại $INSTDIR."
  Call LogUpdate
  ; Nâng cấp im lặng (tự cập nhật): mở lại app sau khi cài xong.
  ${If} ${Silent}
    Push "Mở lại StudyApp sau nâng cấp im lặng."
    Call LogUpdate
    Exec '"$INSTDIR\StudyApp.exe"'
  ${EndIf}
FunctionEnd

Function .onInstFailed
  Push "Cài đặt THẤT BẠI (v${VERSION}, $INSTDIR)."
  Call LogUpdate
  ; Nếu đã đổi tên file cũ mà file mới chưa ghi được, trả lại tên cũ để
  ; app cũ vẫn mở được thay vì hỏng hẳn.
  ${IfNot} ${FileExists} "$INSTDIR\StudyApp.exe"
    Rename "$INSTDIR\StudyApp.exe.old" "$INSTDIR\StudyApp.exe"
  ${EndIf}
  ${IfNot} ${FileExists} "$INSTDIR\resources\app.asar"
    Rename "$INSTDIR\resources\app.asar.old" "$INSTDIR\resources\app.asar"
  ${EndIf}
FunctionEnd

Section "StudyApp (bắt buộc)" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"
  ; Đổi tên exe/asar cũ trước khi ghi đè: file còn bị khóa (antivirus quét,
  ; tiến trình vừa tắt) vẫn rename được trên Windows, ghi đè thẳng thì không.
  Delete "$INSTDIR\StudyApp.exe.old"
  Rename "$INSTDIR\StudyApp.exe" "$INSTDIR\StudyApp.exe.old"
  Delete "$INSTDIR\resources\app.asar.old"
  Rename "$INSTDIR\resources\app.asar" "$INSTDIR\resources\app.asar.old"
  File /r "${APP_DIR}\*.*"
  File "assets\icon.ico"
  Delete /REBOOTOK "$INSTDIR\StudyApp.exe.old"
  Delete /REBOOTOK "$INSTDIR\resources\app.asar.old"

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
  ; Đang chạy thì nhắc đóng / im lặng thì đóng rồi chờ thoát hẳn.
  StrCpy $R0 0
  StrCpy $R1 0
  wait_loop:
  nsExec::ExecToStack 'cmd.exe /c tasklist /FI "IMAGENAME eq StudyApp.exe" /NH | find /I "StudyApp.exe"'
  Pop $0
  Pop $1
  ${If} $0 != 0
    Return
  ${EndIf}
  ${If} ${Silent}
  ${AndIf} $R1 == 0
    nsExec::ExecToLog 'taskkill /IM StudyApp.exe /F'
    StrCpy $R1 1
  ${EndIf}
  ${If} $R0 >= 60
    ${If} ${Silent}
      Abort "StudyApp vẫn đang chạy nên không gỡ cài đặt được."
    ${Else}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION \
        "StudyApp đang chạy. Hãy đóng app rồi bấm Retry (Thử lại) để gỡ cài đặt." \
        IDRETRY retry_wait
      Abort "Đã hủy gỡ cài đặt vì StudyApp đang chạy."
      retry_wait:
      StrCpy $R0 0
      Goto wait_loop
    ${EndIf}
  ${EndIf}
  Sleep 500
  IntOp $R0 $R0 + 1
  Goto wait_loop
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
