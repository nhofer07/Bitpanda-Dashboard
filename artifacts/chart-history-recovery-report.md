# Prüfung der Portfolio-Sicherungen

Geprüft am 15.11.2026: Export von Nicos Synology-Datenordner und seinen Update-Sicherungen.

- 167 enthaltene Backuparchive durchsucht.
- 1.591 gespeicherte Datenbestände ausgewertet; keine Lesefehler.
- 1.420 Bestände enthalten lokale Portfolio-Messungen. Frühester Messzeitpunkt: 29.09.2026, 10:09:04 UTC.
- 171 Bestände enthalten einen gespeicherten Bitpanda-API-Verlauf, ausschließlich `DAY`. Frühester API-Punkt: 27.10.2026, 19:40 UTC.
- Kein gespeicherter `YEAR`-Verlauf gefunden.

Die ursprünglichen Chartwerte vor dem 20.11.2025 sind in diesen Sicherungen nicht enthalten und konnten daraus nicht wiederhergestellt werden. Diese Aussage betrifft die geprüften Dateien; über andere externe Kopien oder anbieterinterne Daten sagt sie nichts aus.

Die Prüfung hat die Originaldaten und Sicherungen nicht geändert. Der private Export und der ausführliche maschinenlesbare Prüfbericht liegen lokal unter `~/.bitpanda-history-recovery/` und sind nicht im Update-Paket enthalten.

Das vorbereitete Update archiviert künftig den rollierenden Jahresverlauf automatisch im Kontoordner als `portfolio-history-archive.json`, mit Recovery-Kopie und täglichen Sicherungen. „Gesamt“ liest dieses Archiv; „1 Jahr“ bleibt der aktuelle API-Zeitraum. Das Update wurde auf der Synology installiert. Im laufenden Dashboard wurde am 15.11.2026 die aus dem dauerhaften Archiv geladene Gesamtansicht bestätigt.
