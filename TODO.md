# TODO

## Vor dem Merge
- [x] Playwright-E2E-Tests laufen lassen (auch die Git-Ansicht)
- [x] Desktop-App geprüft (offen: Resume bei agy, braucht Hearth-Hooks in agy)
- [x] README um die neuen Funktionen ergänzen

## Später
- [ ] OpenCode-Hooks: per Plugin in `~/.config/opencode/plugins/`, damit Status und Resume beim Restart gehen.
      Zuerst mit einem Test-Plugin aufzeichnen, welche Events und Session-ID 2.6.7 wirklich meldet.
- [ ] Codex kürzt die Zeitlimits von `SessionEnd` und `Interrupt` auf 3 s (beheben heißt neu trusten)
- [ ] Nur bei Bedarf: WebGL-Renderer, seltener pollen
