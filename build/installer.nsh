; 프로그램을 지울 때 Windows 시작 프로그램 등록도 함께 지웁니다. (개선 1번 보완)
!macro customUnInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.chamssaem.lessonkit"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "com.chamssaem.lessonkit"
!macroend
