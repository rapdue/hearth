; Second start menu entry: Hearth without a window, opened in the default browser (--server).
!macro customInstall
  CreateShortCut "$SMPROGRAMS\Hearth (Browser).lnk" "$INSTDIR\Hearth.exe" "--server" "$INSTDIR\Hearth.exe" 0
!macroend
!macro customUnInstall
  Delete "$SMPROGRAMS\Hearth (Browser).lnk"
!macroend
