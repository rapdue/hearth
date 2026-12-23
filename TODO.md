# TODO

## Vor dem Merge
- [ ] Playwright-E2E-Tests laufen lassen (auch die Git-Ansicht)
- [ ] Desktop-App ausprobieren (bisher nur im Browser getestet)
- [ ] README um die neuen Funktionen ergänzen

## Später
- [ ] OpenCode-Hooks: per Plugin in `~/.config/opencode/plugins/`, damit Status und Resume beim Restart gehen.
      Zuerst mit einem Test-Plugin aufzeichnen, welche Events und Session-ID 2.6.7 wirklich meldet.
- [ ] `AttachConsole failed` beim Schließen eines Terminals (node-pty)
- [ ] Codex kürzt die Zeitlimits von `SessionEnd` und `Interrupt` auf 3 s (beheben heißt neu trusten)
- [ ] Nur bei Bedarf: gzip, Flusskontrolle bei viel Ausgabe, WebGL-Renderer, seltener pollen
