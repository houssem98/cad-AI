; The installer keeps a copy of itself under the updater cache for later updates, and the stock uninstaller leaves it.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    RMDir /r "$LOCALAPPDATA\react-example-updater"
  ${endIf}
!macroend
