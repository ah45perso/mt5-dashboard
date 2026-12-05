; Détection automatique de MetaTrader 5 lors de l'installation de MT5Dash
; Si aucun terminal64.exe n'est trouvé, propose d'ouvrir la page officielle de téléchargement.

!macro customInit
  Push $R0
  Push $R1
  Push $R2
  StrCpy $R2 "0"

  ; 1. Emplacements standards 64 bits et 32 bits
  IfFileExists "$PROGRAMFILES64\MetaTrader 5\terminal64.exe" mt5_check_found
  IfFileExists "$PROGRAMFILES\MetaTrader 5\terminal64.exe" mt5_check_found

  ; 2. Recherche de terminaux MT5 personnalisés par courtier dans Program Files (64 bits)
  FindFirst $R0 $R1 "$PROGRAMFILES64\*MetaTrader*"
  mt5_loop64:
    StrCmp $R1 "" mt5_loop64_done
    IfFileExists "$PROGRAMFILES64\$R1\terminal64.exe" mt5_loop64_hit
    FindNext $R0 $R1
    Goto mt5_loop64
  mt5_loop64_hit:
    StrCpy $R2 "1"
  mt5_loop64_done:
  FindClose $R0
  StrCmp $R2 "1" mt5_check_done

  ; 3. Recherche dans Program Files (x86)
  FindFirst $R0 $R1 "$PROGRAMFILES\*MetaTrader*"
  mt5_loop32:
    StrCmp $R1 "" mt5_loop32_done
    IfFileExists "$PROGRAMFILES\$R1\terminal64.exe" mt5_loop32_hit
    FindNext $R0 $R1
    Goto mt5_loop32
  mt5_loop32_hit:
    StrCpy $R2 "1"
  mt5_loop32_done:
  FindClose $R0
  StrCmp $R2 "1" mt5_check_done

  ; 4. Vérification du registre Windows (clé MetaQuotes)
  ClearErrors
  ReadRegStr $R0 HKCU "Software\MetaQuotes\Terminal" ""
  IfErrors mt5_check_done
    StrCpy $R2 "1"
    Goto mt5_check_done

  mt5_check_found:
    StrCpy $R2 "1"

  mt5_check_done:
  StrCmp $R2 "1" mt5_skip_prompt

  MessageBox MB_YESNO|MB_ICONINFORMATION \
    "MetaTrader 5 ne semble pas être installé sur cet ordinateur.$\r$\n$\r$\nMT5Dash a besoin du terminal MetaTrader 5 Windows pour lire vos statistiques en lecture seule.$\r$\n$\r$\nSouhaitez-vous ouvrir la page officielle de téléchargement de MetaTrader 5 dans votre navigateur ?$\r$\n(L'installation de MT5Dash se poursuivra ensuite normalement.)" \
    IDNO mt5_skip_prompt

  ExecShell "open" "https://www.metatrader5.com/fr/download"

  mt5_skip_prompt:
  Pop $R2
  Pop $R1
  Pop $R0
!macroend
