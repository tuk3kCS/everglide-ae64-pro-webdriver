# Web Driver localization

This local experiment uses [languages.xml](../languages.xml) for the main driver, the legacy layout and the About window. The language selector reads the catalog when the page opens. Changing language updates the displayed text without replacing the editor or saving a profile to the keyboard. Each layout remembers its language in browser storage.

## Edit translations in the local spreadsheet

Double-click [Open editor.pyw](../tools/language-editor/Open%20editor.pyw) on Windows. Alternatively run `python -B tools/language-editor/editor.py --open` from the repository root with Python 3.10 or newer. The editor listens on this computer at [port 4196](http://127.0.0.1:4196/) by default. It loads every language in this checkout’s XML file, using English keys as rows.

Search by key or text, select a section or show English alongside a single translation. Tab moves to the next cell. Edits save to disk after 700 ms of inactivity. Ctrl+S and **Save now** save immediately. **Undo** reverts the last editing session in a cell, even after an autosave. Clear a translation for English fallback. An empty grammar suffix is deliberately silent. Keep numbered placeholders, including repeats. Invalid entries pause automatic saves until corrected. Click **Reload** to read external changes after copying any unsaved work.

The first original file and the version preceding the last save are kept under `%LOCALAPPDATA%/AE64-language-editor/` as `original.xml` and `previous.xml`. A new save replaces the previous backup. Refresh a driver served from the checkout to view edits. A separately staged LAN site needs restaging. The editor does not deploy files or communicate with a keyboard.

## Add a language

1. Open `languages.xml` in a UTF-8 editor. Add a language block just before `</translations>`. Give it a unique language code and a name in that language.
2. Copy the English entries you want to translate. Keep the keys and replace only the text. Omitted and empty strings use English, so a partial translation is enough to start. For an intentionally silent grammar fragment, use the explicit form `<string key="grammar.pluralSuffix" empty="true" />` as in Vietnamese.
3. Serve the repository from localhost, reload the page and choose the new language. No rebuild is needed.

```xml
<language code="fr" name="Français">
  <string key="language">Langue</string>
  <string key="index.TryOutReloaded">Essayer Reloaded</string>
  <string key="profileNumber">Profil {0}</string>
</language>
```

Keep each numbered placeholder such as `{0}` and `{1}`. You can move these within a sentence. A translation with different placeholder numbers falls back to English. Write plain text and escape `&` as `&amp;` and `<` as `&lt;`. HTML in a translation stays text. Keep firmware versions, connector names, units and physical key names recognizable.

If a refresh appears to ignore edits, check the browser console for an XML error. Duplicate keys, repeated languages, nested elements or malformed XML invalidate the file. The driver tries the last valid catalog for this tab. If none exists, it shows a retry button.

## Add a message

- Add an English string using a stable key, for example `lighting.saved`. Mirror the new key in the other language blocks.
- Use `⟦lighting.saved⟧` in a text node, title, placeholder or accessible label. For a dynamic message, `⟦profileNumber¦3⟧` supplies 3 as `{0}`. Additional arguments use the same separator. Keep a reference within one text node or attribute.
- Keep HTML, CSS classes, option values, commands and data attributes in the code. The locale renderer updates text and display attributes. It skips raw code, preformatted diagnostic data, text areas and elements marked `data-no-i18n`.
- Use `localeLiteral(name)` at display sites for user-supplied names that may contain the reserved characters `⟦`, `⟧` or `¦`. Continue to use the normal HTML escaping helper where required. Save the original name.
- Prefer stable numeric IDs or flags for control flow. Use `displayText()` for a visible-text comparison or search. Keep device packets, profile names, stored JSON, raw diagnostic identifiers and firmware approval metadata language-independent.
- Firmware descriptions and changelogs use `release.<id>.description`, `release.<id>.changelogTitle` and `release.<id>.change0` onward. Keep these aligned with the firmware catalog. Unknown releases use the supplied release metadata.

## Check changes

Run `node smoke-test.cjs` and `node tests/localization-browser-tests.cjs` from the repository root. The latter uses Playwright with Edge by default. It serves fixtures in memory and disables WebHID. It tests partial translations, reordered placeholders, plain text, language persistence, literal profile names, unsaved edits, missing references, the main and legacy screens, About and recovery from a bad XML refresh.

English, Vietnamese, Brazilian Portuguese (pt-BR) and Russian (ru) cover the main, legacy and About screens. Standard key names, product names and units can be identical across languages. The separate key-capture utility, static search metadata, filenames, hardware identifiers, physical key legends and developer logs are outside the translated driver interface.
