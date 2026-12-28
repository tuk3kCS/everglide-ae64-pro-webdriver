"""Loopback-only editor for this checkout's languages.xml. Python 3.10+, no dependencies."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
from threading import Lock
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import webbrowser
from http.client import HTTPConnection
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[1] / "languages.xml"
BACKUPS = Path(os.getenv("LOCALAPPDATA") or Path.home()) / "AE64-language-editor"
LOCK = Lock()
FILES = {"/": ("index.html", "text/html"), "/editor.js": ("editor.js", "text/javascript"),
         "/editor.css": ("editor.css", "text/css")}
TOKEN = re.compile(r"\{[0-9]+\}")
BLOCK = re.compile(r'<language\b[^>]*>.*?</language>', re.S)
ENTRY = re.compile(r'<string\b[^>]*?(?:/>|>[^<]*</string>)')
COMMENT = re.compile(r'<!--.*?-->', re.S)


class Conflict(Exception):
    pass


def revision(data):
    return hashlib.sha256(data).hexdigest()


def parse(data):
    text = data.decode("utf-8")
    if "<!" in COMMENT.sub("", text):
        raise ValueError("Unsupported XML declaration or markup.")
    root = ET.fromstring(text)
    if root.tag != "translations":
        raise ValueError("Expected a translations document.")
    # Locate cells in the original text, preserving comments, line endings and untouched entities.
    masked = COMMENT.sub(lambda m: " " * len(m[0]), text)
    blocks = list(BLOCK.finditer(masked))
    languages, positions = {}, {}
    for lang, block in zip(root, blocks, strict=True):
        code = lang.get("code", "")
        if lang.tag != "language" or not re.fullmatch(r"[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*", code) or code in languages:
            raise ValueError("Invalid or duplicate locale " + code)
        values = {}
        languages[code] = {"name": lang.get("name", code), "values": values}
        for node, match in zip(lang, ENTRY.finditer(masked, *block.span()), strict=True):
            key = node.get("key", "")
            if (node.tag != "string" or len(node) or not re.fullmatch(r"[\w.-]+", key, re.ASCII)
                    or key in values or set(node.attrib) - {"key", "empty"}):
                raise ValueError("Invalid or duplicate entry " + code + " / " + key)
            if ET.fromstring(match[0]).get("key") != key:
                raise ValueError("Could not locate " + key)
            values[key] = "" if node.get("empty") == "true" else node.text
            positions[code, key] = match.span()
        end = block.end() - len("</language>")
        positions[code, None] = (end, end)
    if not languages.get("en", {}).get("values", {}).get("language"):
        raise ValueError("Missing English source strings.")
    return text, languages, positions


def catalog(source):
    data = source.read_bytes()
    _, languages, _ = parse(data)
    return {"version": revision(data), "languages": languages}


def encode_changes(data, edits):
    if not isinstance(edits, list) or not 1 <= len(edits) <= 15000:
        raise ValueError("Expected a batch of cell edits.")
    text, languages, spans = parse(data)
    english = languages["en"]["values"].copy()
    replacements, touched = {}, set()
    for edit in edits:
        if not isinstance(edit, dict) or not all(isinstance(edit.get(k), str) for k in ("code", "key", "text")):
            raise ValueError("Invalid edit.")
        code, key, value = edit["code"], edit["key"], edit["text"]
        if code not in languages or key not in english or (code, key) in replacements:
            raise ValueError("Unknown or duplicate cell.")
        if (not value.strip() and (code == "en" or value)) or len(value) > 65536:
            raise ValueError("Empty, whitespace-only or oversized entry for " + key)
        touched.add(key)
        old = languages[code]["values"].get(key)
        empty = not value and (old == "" or key == "grammar.pluralSuffix")
        languages[code]["values"][key] = "" if empty else value or None
        replacements[code, key] = (f'<string key="{key}" empty="true" />' if empty else
                                   f'<string key="{key}">{escape(value)}</string>')
    for key in touched:
        expected = sorted(TOKEN.findall(english[key]))
        for code, lang in languages.items():
            value = lang["values"].get(key)
            if value is not None and sorted(TOKEN.findall(value)) != expected:
                raise ValueError(f"Check placeholders in {code} / {key}. Expected " + " ".join(expected))
    pieces, pos = [], 0
    changes = []
    newline = "\r\n" if "\r\n" in text else "\n"
    for (code, key), replacement in replacements.items():
        if (code, key) not in spans:
            replacement = "  " + replacement + "\n  "
        start, end = spans.get((code, key), spans[code, None])
        changes.append((start, end, replacement.replace("\n", newline)))
    for start, end, replacement in sorted(changes):
        pieces.extend([text[pos:start], replacement])
        pos = end
    updated = ("".join(pieces) + text[pos:]).encode()
    if parse(updated)[1] != languages:
        raise ValueError("XML round-trip check failed. No changes were written.")
    return updated


def atomic_write(path, data):
    tmp = tempfile.NamedTemporaryFile(dir=path.parent, prefix=".ae64-", delete=False)
    try:
        with tmp:
            tmp.write(data)
            tmp.flush()
            os.fsync(tmp.fileno())
        os.replace(tmp.name, path)
    finally:
        Path(tmp.name).unlink(missing_ok=True)


def save(source, backups, payload):
    with LOCK:
        old = source.read_bytes()
        if not isinstance(payload, dict) or payload.get("version") != revision(old):
            raise Conflict("The XML changed on disk. Reload before saving.")
        new = encode_changes(old, payload.get("edits"))
        if old != new:
            backups.mkdir(parents=True, exist_ok=True)
            if not (backups / "original.xml").exists():
                atomic_write(backups / "original.xml", old)
            atomic_write(backups / "previous.xml", old)
            if source.read_bytes() != old:
                raise Conflict("The XML changed during the save. Reload before saving.")
            atomic_write(source, new)
        return {"version": revision(new)}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        # pythonw.exe has no stderr stream when opened from Explorer.
        pass

    def reply(self, status, obj, mime="application/json"):
        data = obj if isinstance(obj, bytes) else json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(data)

    def allowed(self):
        return self.headers.get("Host") == self.server.host

    def do_GET(self):
        if not self.allowed():
            return self.reply(403, {})
        if self.path in FILES:
            filename, mime = FILES[self.path]
            return self.reply(200, (HERE / filename).read_bytes(), mime)
        if self.path == "/instance":
            return self.reply(200, revision(bytes(self.server.source)))
        if self.path == "/catalog":
            try:
                return self.reply(200, catalog(self.server.source))
            except (ValueError, OSError, ET.ParseError) as error:
                return self.reply(422, {"error": str(error)})
        self.reply(404, {})

    def do_POST(self):
        if (not self.allowed() or self.path != "/save" or self.headers.get("Origin") != "http://" + self.server.host
                or self.headers.get("Content-Type") != "application/json" or self.headers.get("X-AE64-Editor") != "1"):
            return self.reply(403, {})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 4_000_000:
                return self.reply(413, {"error": "Invalid request size."})
            payload = json.loads(self.rfile.read(length))
            result = save(self.server.source, self.server.backups, payload)
        except Conflict as error:
            return self.reply(409, {"error": str(error)})
        except (ValueError, OSError, ET.ParseError) as error:
            return self.reply(422, {"error": str(error)})
        self.reply(200, result)


def make_server(port=4196, source=SOURCE, backups=BACKUPS):
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.host = "127.0.0.1:" + str(server.server_port)
    server.source, server.backups = source, backups
    return server


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    try:
        server = make_server()
    except OSError:
        if not args.open:
            raise
        client = HTTPConnection("127.0.0.1", 4196, timeout=2)
        try:
            client.request("GET", "/instance")
            result = client.getresponse()
            if result.status == 200 and result.read(128) == json.dumps(revision(bytes(SOURCE))).encode():
                webbrowser.open("http://127.0.0.1:4196/")
                raise SystemExit(0)
        except OSError:
            pass
        finally:
            client.close()
        server = make_server(0)
    with server:
        print("http://" + server.host + "/  |  " + str(SOURCE), flush=True)
        if args.open:
            webbrowser.open("http://" + server.host + "/")
        server.serve_forever()


if __name__ == "__main__":
    main()
