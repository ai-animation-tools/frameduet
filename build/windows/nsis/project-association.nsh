!include "Integration.nsh"

!define FRAMEDUET_PROJECT_PROGID "FrameDuet.Project"
!define FRAMEDUET_PROJECT_CLASS "Software\Classes\${FRAMEDUET_PROJECT_PROGID}"
!define FRAMEDUET_PROJECT_OPEN_WITH "Software\Classes\.frameduet\OpenWithProgids"
!define FRAMEDUET_PROJECT_COMMAND "$\"$INSTDIR\${PRODUCT_EXECUTABLE}$\" $\"%1$\""

!macro frameduet.associateProject
    File "..\project.ico"
    WriteRegStr HKCU "${FRAMEDUET_PROJECT_CLASS}" "" "FrameDuet Project"
    WriteRegStr HKCU "${FRAMEDUET_PROJECT_CLASS}\DefaultIcon" "" "$\"$INSTDIR\project.ico$\",0"
    WriteRegStr HKCU "${FRAMEDUET_PROJECT_CLASS}\shell\open\command" "" "${FRAMEDUET_PROJECT_COMMAND}"
    ; OpenWithProgids добавляет вариант в системный выбор программы.
    WriteRegStr HKCU "${FRAMEDUET_PROJECT_OPEN_WITH}" "${FRAMEDUET_PROJECT_PROGID}" ""
    ${NotifyShell_AssocChanged}
!macroend

!macro frameduet.unassociateProject
    ; После установки в другую папку прежний деинсталлятор теряет право удалять регистрацию.
    ReadRegStr $0 HKCU "${FRAMEDUET_PROJECT_CLASS}\shell\open\command" ""
    ${If} $0 == "${FRAMEDUET_PROJECT_COMMAND}"
        DeleteRegValue HKCU "${FRAMEDUET_PROJECT_OPEN_WITH}" "${FRAMEDUET_PROJECT_PROGID}"
        DeleteRegKey HKCU "${FRAMEDUET_PROJECT_CLASS}"
        ${NotifyShell_AssocChanged}
    ${EndIf}
!macroend
