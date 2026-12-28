from pathlib import Path
import re
import signal
import sys
import tempfile
import termios

sys.dont_write_bytecode = True
from pty_driver import resize, send, session, supervise, until


def navigate(master):
    def frame(key, line, expected):
        if key:
            send(master, key)
        screen = until(master, f" {line}/19 ".encode())
        assert expected.encode() in screen, (key, screen)

    frame(b"", 1, "3 Preview")
    frame(b"1", 1, "requireAuth  L1–4")
    frame(b"]", 6, "validateSession  L6–13")
    frame(b"[", 1, "1 Outline")
    frame(b"2", 1, "export function requireAuth(cookie:")
    frame(b"d", 6, "2 Signatures")
    frame(b"d", 15, "function readCache(")
    frame(b"1", 15, "1 Outline")
    frame(b"u", 7, "const session = readCache(cache, key)")
    frame(b"u", 3, "return validateSession(cookie, cache, now)")
    frame(b"U", 7, "const session = readCache(cache, key)")
    send(master, b"\x0bforward")
    assert b"Go forward after jump  U" in until(master, "forward▏".encode())
    frame(b"\r", 15, "readCache  L15")
    frame(b"\x7f", 7, "const session = readCache(cache, key)")
    frame(b"u", 3, "return validateSession(cookie, cache, now)")
    frame(b"4", 3, "4 Source")
    frame(b"1", 3, "1 Outline")
    frame(b"/const expiry\r", 10, "const expiry = session.expiresAt")
    frame(b":16\r", 16, "const entry")
    send(master, b"U")
    assert b"16/19 " in until(master, b"No later jump")
    send(master, b"q")


def go_to_line(master):
    def frame(key, marker, expected):
        if key:
            send(master, key)
        screen = until(master, marker.encode()).rsplit(b"\x1b[2J", 1)[-1].decode()
        assert expected in screen, (key, screen)
        return screen

    frame(b"", ": line", "3 Preview")
    frame(b"]", "6/19 ", "validateSession")
    frame(b"f", "6/19 ", "▸ L6–13")
    frame(b"1", "6/19 ", "1 Outline")
    frame(b"g", "1/19 ", "requireAuth")
    frame(b":20\r", "Out of range", ":20!")
    frame(b"\x1b", "1/19 ", "▸ L6–13")
    frame(b":19", ":19▏", "Esc cancel")
    resize(master, 2, 3)
    frame(b"", "19▏", "\x1b[2;1H")
    frame(b"\x7f", ":1▏", "\x1b[2;1H")
    resize(master, 7, 100)
    frame(b"", "Enter go", ":1▏")
    screen = frame(b"0\r", "10/19 ", "const expiry = session.expiresAt")
    assert "▸ L6–13" not in screen
    frame(b"u", "1/19 ", "requireAuth")
    send(master, b"q")


def shared_rows(master, rust):
    def frame(key, marker):
        if key:
            send(master, key)
        return until(master, marker.encode()).rsplit(b"\x1b[2J", 1)[-1].decode()

    frame(b"", "3 Preview")
    original = frame(b"4", "4 Source")
    block = frame(b"z", "z/Esc back")
    if rust:
        assert "impl 中" in original and "outside" in original
        assert "impl" not in block and "outside" not in block and "café" in block
        styled = frame(b"G", "3/3 ")
        assert " 1 │\x1b[35mpub\x1b[39m \x1b[35mfn\x1b[39m" in styled, styled
        frame(b"/outside\r", "No match for /outside")
        frame(" /café\r".lstrip().encode(), "1/3   /café")
        resize(master, 3, 8)
        narrow = frame(b"", "\x1b[3;1H")
        assert " 1 │café" in narrow, narrow
        resize(master, 7, 100)
        frame(b"", "\x1b[7;1H")
    else:
        assert "const other" in original and "const unrelated" in original
        assert "other" not in block and "unrelated" not in block
        assert " 1 │function foo(){return 3;}" in block
        frame(b"/other\r", "No match for /other")
        frame(b"/unrelated\r", "No match for /unrelated")
    assert frame(b"z", "4 Source") == original
    send(master, b"q")


def isolation(master):
    def frame(key, marker, isolated=True):
        if key:
            send(master, key)
        screen = until(master, marker.encode()).rsplit(b"\x1b[2J", 1)[-1].decode()
        if isolated:
            assert "requireAuth" not in screen and "JSON.parse" not in screen, screen
        return screen

    frame(b"", "z isolate", False)
    frame(b"]", "6/19 ", False)
    before = frame(b"f", "▸ L6–13", False)
    block = frame(b"z", "z/Esc back")
    assert "Isolated L6–13" in block and " 10 │  const expiry" in block
    assert " 13 │}" in frame(b"G", "13/19 ")
    frame(b"\x1b[6~", "13/19 ")
    frame(b"g", "6/19 ")
    frame(b"/zq?", "/zq?▏")
    assert frame(b"\x1b", "z/Esc back") == block
    frame(b"/cookie\r", "No match for /cookie")
    frame(b"/return\r", "8/19   /return")
    frame(b"N", "12/19 ")
    frame(b"n", "8/19 ")
    frame(b"?", "Isolation help")
    frame(b"\x1b", "8/19 ")
    resize(master, 3, 14)
    frame(b"", "\x1b[3;1H")
    resize(master, 7, 100)
    frame(b"", "\x1b[7;1H")
    assert frame(b"z", "▸ L6–13", False) == before
    frame(b"z", "z/Esc back")
    assert frame(b"\x1b", "▸ L6–13", False) == before
    frame(b"z", "z/Esc back")
    send(master, b"q")


def folding(master):
    def frame(key, line, expected, hidden=()):
        if key:
            send(master, key)
        screen = until(master, f" {line}/19 ".encode()).rsplit(b"\x1b[2J", 1)[-1].decode()
        assert all(text in screen for text in expected), (key, screen)
        assert all(text not in screen for text in hidden), (key, screen)

    first, second, third = "▸ L1–4", "▸ L6–13", "▸ L15–19"
    frame(b"", 1, ["3 Preview", "return validateSession"])
    frame(b"4", 1, ["4 Source"])
    frame(b"j", 2, ["if (!cookie)"])
    frame(b"f", 1, [first], ["return validateSession"])
    frame(b"]", 6, [first, "const expiry ="])
    frame(b"f", 6, [first, second], ["const expiry ="])
    frame(b"]", 15, ["JSON.parse"])
    frame(b"f", 15, [first, second, third])
    frame(b"g", 1, [first, second, third])
    frame(b"d", 6, [first, third, "const expiry ="], [second])
    frame(b"f", 6, [first, second, third])
    frame(b"u", 3, [second, third, "return validateSession"], [first])
    frame(b"1", 3, [second, third, "return validateSession"])
    frame(b"/const expiry\r", 10, [third, "const expiry = session"], [second])
    send(master, b"q")


def symbols(master):
    def frame(key, marker, expected):
        if key:
            send(master, key)
        screen = until(master, marker.encode()).rsplit(b"\x1b[2J", 1)[-1].decode()
        assert expected in screen, (key, screen)
        assert "\x1b]52" not in screen and "\x07" not in screen

    frame(b"", "@ symbols", "3 Preview")
    frame(b"4", "1/6 ", "4 Source")
    frame(b"/origin\r", "n next", "2/6 ")
    frame(b"@", "1/3   ↑↓", "L5  quick")
    frame(b"qz", "No matches", "@qz▏")
    frame(b"\r", "0/0   ↑↓", "No matches")
    frame(b"\x1b", "n next", "2/6 ")
    frame(b"@Q", "1/2   ↑↓", "L3  quick")
    frame(b"\x1b[B", "2/2   ↑↓", "\x1b[7mL5  quick")
    resize(master, 3, 5)
    frame(b"", "2/2", "\x1b[7mL5  q")
    resize(master, 7, 100)
    frame(b"", "2/2   ↑↓", "L5  quick")
    frame(b"\r", "5/6 ", "def quick():")
    frame(b"u", "2/6 ", "origin")
    send(master, b"q")


def context(master):
    def frame(key, marker, expected):
        if key:
            send(master, key)
        screen = until(master, marker.encode()).rsplit(b"\x1b[2J", 1)[-1].decode()
        assert expected in screen, (key, screen)
        return screen

    frame(b"", "i context", "3 Preview")
    frame(b"1", "1/19 ", "1 Outline")
    frame(b"/const expiry\r", "10/19 ", "const expiry =")
    screen = frame(b"i", "1/6   Enter", "L6–13  function validateSession")
    assert "in  L3:10  requireAuth" in screen and "out L7:19  readCache" in screen
    assert "guard L8:" in screen and "guard L9:" in screen
    resize(master, 3, 12)
    frame(b"", "1/6   Enter", "in  L3:10")
    frame(b"\x1b[B", "2/6   Enter", "out L7:19")
    resize(master, 7, 100)
    frame(b"", "2/6   Enter", "readCache")
    frame(b"\x1b", "n next", "10/19   /const expiry")
    frame(b"i", "1/6   Enter", "requireAuth")
    frame(b"\r", "3/19 ", "return validateSession(")
    frame(b"u", "10/19 ", "const expiry =")
    frame(b"ij", "2/6   Enter", "out L7:19")
    frame(b"\r", "7/19 ", "const session = readCache")
    frame(b"u", "10/19 ", "const expiry =")
    send(master, b"q")


def evidence(master):
    def frame(key, marker):
        if key:
            send(master, key)
        return until(master, marker).rsplit(b"\x1b[2J", 1)[-1].decode()

    frame(b"", b"1/6 ")
    outline = frame(b"1", b"1/6 ")
    assert "1 Outline" in outline and "中().await" not in outline
    sites = frame(b"i", b"1/2   Enter")
    assert "guard L2:13  return" in sites and "L4:9  await" in sites
    assert "\\x1b]52;bad\\x07" in sites and "\x1b]52" not in sites
    resize(master, 3, 12)
    frame(b"", b"1/2   Enter")
    assert "L4:9  await" in frame(b"\x1b[B", b"2/2   Enter")
    resize(master, 7, 100)
    frame(b"", b"2/2   Enter")
    assert "中().await" in frame(b"\r", b"4/6 ")
    assert frame(b"u", b"1/6 ") == outline
    send(master, b"q")


def callers(master):
    def frame(key, marker, expected):
        if key:
            send(master, key)
        screen = until(master, marker)
        assert expected.encode() in screen, (key, screen)
        assert b"\x1b]52" not in screen and b"\x07" not in screen

    frame(b"", b"c callers", "3 Preview")
    frame(b"4", b"1/9 ", "4 Source")
    frame(b"f", b"1/9 ", "▸ L1–3")
    frame(b"]", b"4/9 ", "beta")
    frame(b"f", b"4/9 ", "▸ L4–6")
    frame(b"]", b"7/9 ", "function target")
    frame(b"c", b"1/2   Enter", "L2:10  alpha")
    resize(master, 3, 42)
    frame(b"", b"1/2   Enter", "Callers of target")
    frame(b"\x1b[B", b"2/2   Enter", "L5:10  beta")
    frame(b"\x1b", b"7/9 ", "function target")
    resize(master, 10, 100)
    frame(b"", b"7/9 ", "▸ L4–6")
    frame(b"c", b"1/2   Enter", "\\x1b]52;safe\\x07")
    frame(b"j", b"2/2   Enter", "L5:10  beta")
    frame(b"\r", b"5/9 ", 'return target("second")')
    frame(b"u", b"7/9 ", "▸ L1–3")
    send(master, b"q")


def source_insights(master):
    def frame(key, marker, expected):
        if key:
            send(master, key)
        screen = until(master, marker).rsplit(b"\x1b[2J", 1)[-1].decode()
        assert expected in screen, (key, screen)
        return screen

    frame(b"", b"1/5 ", "3 Preview")
    before = frame(b"1", b"1/5 ", "1 Outline")
    screen = frame(b"s", b"1/4   Enter", "Source insights · run")
    assert "L2:16  Behavior" in screen and "L3:21  Strength" in screen
    assert "Awaits first before second" in screen
    frame(b"\x1b[B", b"2/4   Enter", "skips this call to first")
    assert frame(b"\x1b", b"1/5 ", "1 Outline") == before
    frame(b"sG", b"4/4   Enter", "L4:12  Tradeoff")
    resize(master, 3, 20)
    frame(b"", b"4/4   Enter", "L4:12  Tradeoff")
    resize(master, 7, 100)
    frame(b"", b"4/4   Enter", "can add latency")
    frame(b"\r", b"4/5 ", "return await second(x)")
    assert frame(b"u", b"1/5 ", "1 Outline") == before
    send(master, b"q")


def call_paths(master):
    def frame(key, marker, expected):
        if key:
            send(master, key)
        screen = until(master, marker).rsplit(b"\x1b[2J", 1)[-1].decode()
        assert expected in screen, (key, screen)
        return screen

    frame(b"", b"1/8 ", "3 Preview")
    before = frame(b"1", b"1/8 ", "1 Outline")
    tree = frame(b"t", b"1/3   Enter", "Partial · Call paths · start")
    assert "└─ L2:5  step" in tree and "cycle L6:5  start" in tree
    frame(b"\x1b[B", b"2/3   Enter", "L5:5  leaf")
    resize(master, 3, 19)
    frame(b"", b"2/3   Enter", "L5:5  leaf")
    resize(master, 7, 100)
    frame(b"", b"2/3   Enter", "Partial")
    assert frame(b"\x1b", b"1/8 ", "1 Outline") == before
    frame(b"tj", b"2/3   Enter", "L5:5  leaf")
    frame(b"\r", b"5/8 ", "leaf();")
    assert frame(b"u", b"1/8 ", "1 Outline") == before
    send(master, b"q")


def rust_calls(master):
    def frame(key, marker, expected):
        if key:
            send(master, key)
        screen = until(master, marker).rsplit(b"\x1b[2J", 1)[-1]
        assert expected in screen, (key, screen)
        return screen

    frame(b"", b"1/8 ", b"3 Preview")
    frame(b"1", b"1/8 ", b"1 Outline")
    context = frame(b"i", b"1/2   Enter", b"out L3:12  twice")
    assert b"L3:5  return" in context
    frame(b"\r", b"3/8 ", b"return twice(x)")
    frame(b"d", b"5/8 ", b"twice  L5")
    frame(b"c", b"1/2   Enter", b"L3:12  run")
    frame(b"\x1b[B", b"2/2   Enter", b"L8:15  second")
    frame(b"\r", b"8/8 ", b"twice(2)")
    frame(b"u", b"5/8 ", b"1 Outline")
    frame(b"u", b"3/8 ", b"return twice(x)")
    frame(b"u", b"1/8 ", b"run  L1")
    frame(b"d", b"5/8 ", b"twice  L5")
    frame(b"u", b"3/8 ", b"return twice(x)")
    send(master, b"q")


def rust_reader(master):
    def frame(key, marker, expected, hidden=None):
        if key:
            send(master, key)
        screen = until(master, marker.encode()).rsplit(b"\x1b[2J", 1)[-1].decode()
        assert expected in screen, (key, screen)
        assert not hidden or hidden not in screen, (key, screen)

    frame(b"", "1/14 ", "3 Preview")
    frame(b"1", "1/14 ", "twice  L1–3")
    frame(b"]", "8/14 ", "café  L8–13")
    frame(b"2", "8/14 ", "pub fn café(&self) -> usize", "let a")
    frame(b"3", "8/14 ", "let b = twice(a)", "let hidden")
    frame(b"4", "8/14 ", "4 Source")
    frame(b"f", "8/14 ", "▸ L8–13  café", "let a")
    frame(b"[", "1/14 ", "pub fn twice")
    frame("@CAFÉ".encode(), "@CAFÉ▏", "L8  café")
    frame(b"\r", "8/14 ", "fn café", "▸ L8")
    frame(b"u", "1/14 ", "pub fn twice")
    frame(b"/twice(a)\r", "n next", "10/14 ")
    frame(b"d", "No unique local call", "10/14 ")
    send(master, b"q")


def python_reader(master, stub):
    def frame(key, line, expected, hidden=None):
        if key:
            send(master, key)
        screen = until(master, f" {line}/21 ".encode()).rsplit(b"\x1b[2J", 1)[-1].decode()
        assert expected in screen, (key, screen)
        assert not hidden or hidden not in screen, (key, screen)

    frame(b"", 1, "3 Preview", "message = prefix")
    frame(b"1", 1, "fetch  L1–9", "method")
    frame(b"]", 11, "format_label  L11–12")
    if stub:
        send(master, b"i")
        until(master, b"No resolved local calls")
        frame(b"i", 11, "format_label")
        send(master, b"c")
        until(master, b"No resolved local callers")
    else:
        send(master, b"c")
        assert b"L9:12  fetch" in until(master, b"1/1   Enter")
        frame(b"\r", 9, "return format_label(message)")
        frame(b"\x7f", 11, "format_label  L11–12")
        send(master, b"iG")
        assert b"L12:5  return" in until(master, b"2/2   Enter")
        frame(b"\r", 12, "return value.upper()")
        frame(b"u", 11, "format_label  L11–12", "return value.upper()")
    frame(b"]", 18, "outer  L18–21", "inner")
    frame(b"[", 11, "format_label")
    frame(b"[", 1, "fetch")
    frame(b"2", 1, '@trace("read") @checked async def fetch(', "label = name.strip")
    frame(b"4", 1, "4 Source")
    frame(b"j", 2, "@checked")
    frame(b"f", 1, "▸ L1–9  fetch", "label = name.strip")
    frame(b"/message = prefix\r", 8, "message = prefix + label", "▸ L1–9")
    frame(b"j", 9, "return format_label(message)")
    if stub:
        frame(b"d", 9, "return format_label(message)")
    else:
        frame(b"d", 11, "def format_label(value: str)")
        frame(b"u", 9, "return format_label(message)")
    frame(b"f", 1, "▸ L1–9  fetch")
    frame(b"f", 1, '@trace("read")', "▸ L1–9")
    send(master, b"q")


def browse(master):
    def frame(key, marker, expected):
        if key:
            send(master, key)
        screen = until(master, marker)
        assert expected in screen, (key, screen)
        assert b"\x1b]52" not in screen and b"\x07" not in screen
        assert all(name not in screen for name in (b"ignored", b"node_modules", b"alias", b"hide.ts", b"excluded"))

    frame(b"", b"1/2   Enter", b"examples/")
    frame(b"h", b"1/2   Enter", b"examples/")
    frame(b"j", b"2/2   Enter", b"\x1b[7m src/")
    frame(b"\r", b"1/2   Enter", b"\\x1b]52")
    frame(b"\r", b"Cannot open", b"bad")
    frame(b"\x1b[B", b"2/2   Enter", b"\x1b[7m session.ts")
    frame(b"\r", b"q folder", b"3 Preview")
    frame(b"f", b"q folder", "▸ L1–4".encode())
    frame(b"d", b"6/19 ", b"validateSession")
    frame(b"q", b"2/2   Enter", b"\x1b[7m session.ts")
    frame(b"h", b"2/2   Enter", b"\x1b[7m src/")
    frame(b"r", b"2/2   Enter", b"\x1b[7m src/")
    frame(b"k", b"1/2   Enter", b"examples/")
    frame(b"\r", b"1/1   Enter", b"other.js")
    frame(b"\r", b"q folder", b"return 42")
    frame(b"u", b"No earlier jump", b"return 42")
    frame(b"q", b"1/1   Enter", b"other.js")
    frame(b"h", b"1/2   Enter", b"examples/")
    frame(b"j", b"2/2   Enter", b"src/")
    frame(b"\r", b"1/2   Enter", b"session.ts")
    frame(b"j", b"2/2   Enter", b"session.ts")
    frame(b"\r", b"q folder", b"return validateSession")
    frame(b"q", b"2/2   Enter", b"session.ts")
    send(master, b"q")


def preview_density(master, root):
    def frame(key, marker, expected):
        if key:
            send(master, key)
        screen = until(master, marker).rsplit(b"\x1b[2J", 1)[-1]
        assert expected in screen, (key, screen)
        return screen

    folder = b"p pin/unpin"
    reader = b"q folder"
    frame(b"", folder, b"a.js")
    first = frame(b"\r", reader, b"3 Preview (3")
    assert b"second();" in first and b"last();" in first and b"third();" not in first
    frame(b"+", reader, b"third();")
    frame(b"=", reader, b"fourth();")
    frame(b"f", reader, "▸ L1–7".encode())
    frame(b"-", reader, "▸ L1–7".encode())
    frame(b"f", reader, b"fourth();")
    frame(b"q", folder, b"a.js")
    frame(b"j", folder, b"b.js")
    frame(b"\r", reader, b"3 Preview (4")
    frame(b"/fourth\r", b"n next", b"5/7 ")
    for limit in (3, 2, 1):
        screen = frame(b"-", b"n next", f"3 Preview ({limit}".encode())
        assert b"fourth();" in screen and b"5/7 " in screen
    frame(b"q", folder, b"b.js")
    resumed = frame(b"\r", reader, b"3 Preview (1")
    assert b"5/7 " in resumed and b"fourth();" in resumed and b"last();" not in resumed
    path = root / "b.js"
    path.write_bytes(path.read_bytes().replace(b"fourth", b"updated"))
    changed = frame(b"r", b"Reloaded", b"3 Preview (1")
    assert b"updated();" in changed and b"5/7 " in changed
    frame(b"q", folder, b"b.js")
    send(master, b"q")


def resume_folder(master, root):
    def frame(key, marker, expected):
        if key:
            send(master, key)
        screen = until(master, marker).rsplit(b"\x1b[2J", 1)[-1]
        assert expected in screen, (key, screen)
        return screen

    folder = b"p pin/unpin"
    reader = b"q folder"
    frame(b"", folder, b"src/")
    frame(b"\r", folder, b"session.ts")
    frame(b"p", folder, b"* session.ts")
    frame(b"\r", reader, b"3 Preview")
    frame(b"1", reader, b"1 Outline")
    frame(b"/const expiry\r", b"n next", b"10/19 ")
    frame(b":3\r", b" 3/19 ", b"return validateSession")
    frame(b"u", b"10/19 ", b"const expiry")
    frame(b"q", folder, b"* session.ts")
    frame(b"h", folder, b"src/")
    frame(b"P", b"p unpin", b"src/session.ts")
    resumed = frame(b"\r", reader, b"10/19 ")
    assert b"1 Outline" in resumed and b"const expiry =" in resumed and b"/const expiry" not in resumed
    frame(b"u", b"No earlier jump", b"10/19 ")
    frame(b"U", b"No later jump", b"10/19 ")
    frame(b"2", reader, b"2 Signatures")
    frame(b"q", folder, b"src/")
    frame(b"\x10session", "session▏ 1/1".encode(), b"src/session.ts")
    assert b"2 Signatures" in frame(b"\r", reader, b"10/19 ")
    frame(b"q", folder, b"src/")
    frame(b"\x06const entry\r", b"1/1   ", b"src/session.ts:16")
    frame(b"\r", b"n next", b"16/19 ")
    frame(b"q", folder, b"src/")
    frame(b"\x14validateSession\r", b"1/1   ", b"src/session.ts:6")
    frame(b"\r", b"n next", b"6/19 ")
    frame(b"q", folder, b"src/")
    frame(b"\r", folder, b"* session.ts")
    frame(b"\r", reader, b"6/19 ")
    frame(b"4", reader, b"4 Source")
    path = root / "src/session.ts"
    original = path.read_bytes()
    path.write_bytes(original.replace(b"expiry", b"expire"))
    frame(b"q", folder, b"* session.ts")
    assert b"3 Preview" in frame(b"\r", reader, b"1/19 ")
    frame(b"4", reader, b"4 Source")
    frame(b"G", reader, b"19/19 ")
    path.write_bytes(original)
    frame(b"r", b"Reloaded", b"19/19 ")
    frame(b"q", folder, b"* session.ts")
    assert b"4 Source" in frame(b"\r", reader, b"19/19 ")
    frame(b"q", folder, b"* session.ts")
    (root / ".glimpseignore").write_text("src/")
    frame(b"\r", b"Cannot open", b"session.ts")
    send(master, b"q")


def reload_file(master, path):
    def frame(key, marker, expected):
        if key:
            send(master, key)
        screen = until(master, marker).rsplit(b"\x1b[2J", 1)[-1]
        assert expected in screen, (key, screen)
        assert b"\x1b]52" not in screen and b"\x07" not in screen
        return screen

    frame(b"", b"r reload", b"3 Preview")
    frame(b"2", b"r reload", b"2 Signatures")
    frame(b":2\r", b"2/3 ", b"return 10")
    frame(b"/return\r", b"n next", b"return 10")
    frame(b":3\r", b"3/3 ", "\x1b[7m 3 │}".encode())
    frame(b"u", b"2/3 ", b"return 10")
    frame(b"r", b"Already up to date", b"return 10")
    path.write_bytes(b"bad\0text")
    frame(b"r", b"Cannot reload", b"return 10")
    frame(b"U", b"3/3 ", "\x1b[7m 3 │}".encode())
    frame(b"u", b"2/3 ", b"return 10")
    frame(b"n", b"n next", b"return 10")
    path.write_bytes(b"function after() {\r\n  return 20 // \x1b]52;bad\x07\r\n}\r\n")
    screen = frame(b"r", b"Reloaded", b"2 Signatures")
    assert b"2/3 " in screen and b"return 20" in screen and b"\\x1b]52" in screen
    frame(b"u", b"No earlier jump", b"after")
    frame(b"U", b"No later jump", b"after")
    frame(b"n", b"r reload", b"return 20")
    path.write_text("short")
    frame(b"r", b"Reloaded", b"1/1 ")
    path.rename(path.with_suffix(".old"))
    frame(b"r", b"Cannot reload", b"short")
    path.write_text("replacement")
    frame(b"r", b"Cannot reload", b"short")
    send(master, b"q")


def reading_guide(master, root):
    def frame(key, marker):
        if key:
            send(master, key)
        return until(master, marker).rsplit(b"\x1b[2J", 1)[-1]

    folder = b"p pin/unpin"
    initial = frame(b"", folder)
    assert b"i guide" in initial and b"Atlas checks" not in initial
    frame(b"\r", folder)
    before = frame(b"j", folder)
    assert b"\x1b[7m second" in before
    guide = frame(b"i", b"1/3   Enter")
    assert b"Reading guide" in guide and b"Atlas checks sessions." in guide
    assert b"src/main.ts" in guide and b"Possible entry point" in guide
    assert b"src/session.ts" in guide and b"Named session" in guide
    assert b"main.js" not in guide
    frame(b"?", b"Reading guide help")
    assert frame(b"?", b"1/3   Enter") == guide
    assert frame(b"\x1b", folder) == before
    frame(b"i", b"1/3   Enter")
    frame(b"\x1b[B", b"2/3   Enter")
    resize(master, 3, 24)
    assert b"src/main.ts" in frame(b"", b"\x1b[3;1H")
    resize(master, 7, 100)
    frame(b"", b"2/3   Enter")
    (root / ".glimpseignore").write_text("main.js\nsrc/main.ts\n")
    frame(b"\r", b"Cannot open")
    frame(b"j", b"3/3   Enter")
    assert b"visible_text" in frame(b"\r", b"q folder")
    assert frame(b"q", folder) == before
    send(master, b"q")


def find_files(master, root):
    def frame(key, marker):
        if key:
            send(master, key)
        return until(master, marker).rsplit(b"\x1b[2J", 1)[-1]

    folder = b"p pin/unpin"
    assert b"Ctrl+F" in frame(b"", folder)
    frame(b"\r", folder)
    before = frame(b"j", folder)
    assert b"\x1b[7m second" in before
    frame(b"\x06", b"Find in Files")
    prompt = frame(b"Needle", "/Needle▏".encode())
    assert b"Enter search" in prompt and b"reader.py" not in prompt
    assert frame(b"\x1b", folder) == before
    frame(b"\x06Needle", "/Needle▏".encode())
    results = frame(b"\r", b"1/2")
    assert b"Partial" in results and b"src/reader.py:4" in results
    assert b"hidden" not in results
    (root / "other").write_text("changed")
    frame(b"\r", b"Match changed")
    assert b"src/reader.py:4" in frame(b"\x1b[B", b"2/2")
    resize(master, 3, 24)
    assert b"Partial" in frame(b"", b"\x1b[3;1H")
    resize(master, 7, 100)
    frame(b"", b"\x1b[7;1H")
    opened = frame(b"\r", b"n next")
    assert b"3 Preview" in opened and b"4/5 " in opened and b"message = 'Needle'" in opened
    assert frame(b"q", folder) == before
    send(master, b"q")


def workspace_symbols(master, root):
    def frame(key, marker):
        if key:
            send(master, key)
        return until(master, marker).rsplit(b"\x1b[2J", 1)[-1]

    folder = b"p pin/unpin"
    assert b"Ctrl+T" in frame(b"", folder)
    frame(b"\r", folder)
    before = frame(b"j", folder)
    assert b"second" in before
    frame(b"\x14", b"Workspace Symbols")
    prompt = frame(b"Need", "/Need▏".encode())
    assert b"Enter search" in prompt and b"src/reader.py" not in prompt
    assert frame(b"\x1b", folder) == before
    results = frame(b"\x14Need\r", b"1/2")
    assert b"Partial" in results and b"src/reader.py:3  Needle" in results
    (root / "a.rs").write_text("// Needle() {}")
    frame(b"\r", b"Symbol file changed")
    resize(master, 3, 26)
    frame(b"", b"\x1b[3;1H")
    assert b"reader.py:3" in frame(b"\x1b[B", b"2/2")
    resize(master, 7, 100)
    frame(b"", b"\x1b[7;1H")
    opened = frame(b"\r", b"n next")
    assert b"3/4 " in opened and b"def Needle()" in opened
    assert frame(b"q", folder) == before
    send(master, b"q")


def quick_open(master, root):
    def frame(key, marker):
        if key:
            send(master, key)
        return until(master, marker).rsplit(b"\x1b[2J", 1)[-1]

    folder = b"p pin/unpin"
    assert b"Ctrl+P" in frame(b"", folder)
    frame(b"\r", folder)
    before = frame(b"j", folder)
    assert b"\x1b[7m second" in before
    assert b"other/find.py" in frame(b"\x10", b"Quick Open")
    assert b"No matches" in frame(b"xyz", "/xyz▏".encode())
    assert frame(b"\x1b", folder) == before
    frame(b"\x10", b"Quick Open")
    assert b"other/find.py" in frame(b"OTHER/", "/OTHER/▏ 1/2".encode())
    assert b"other/next.py" in frame(b"\x1b[B", b"2/2")
    (root / ".glimpseignore").write_text("other/next.py")
    frame(b"\r", b"Cannot open")
    frame(b"\x1b[A", b"1/2")
    resize(master, 4, 16)
    assert b"find.py" in frame(b"", b"\x1b[4;1H")
    resize(master, 7, 100)
    frame(b"", b"\x1b[7;1H")
    assert b"visible_text" in frame(b"\r", b"q folder")
    assert frame(b"q", folder) == before
    assert b"next.py" not in frame(b"\x10", b"1/3")
    frame(b"\x1b", folder)
    send(master, b"q")


def command_palette(master):
    def frame(key, marker):
        if key:
            send(master, key)
        return until(master, marker).rsplit(b"\x1b[2J", 1)[-1]

    def palette(query):
        return frame(b"\x0b" + query, b"Commands > " + query + "▏".encode())

    folder = b"p pin/unpin"
    assert b"Ctrl+K" in frame(b"", folder)
    before = frame(b"j", folder)
    assert b"session.ts" in before
    assert b"Reading guide" in palette(b"GuIdE")
    assert frame(b"\x1b", folder) == before
    palette(b"guide")
    frame(b"\r", b"Reading guide")
    assert frame(b"\x1b", folder) == before
    assert b"Find in Files" in palette(b"find")
    frame(b"\r", b"Enter search")
    frame(b"\x1b", folder)
    palette(b"selected file")
    assert b"3 Preview" in frame(b"\r", b"q folder")
    assert b"Outline" in palette(b"outli")
    assert b"1 Outline" in frame(b"\r", b"q folder")
    palette(b"search")
    frame(b"\r", "/▏".encode())
    prior = frame(b"const expiry\r", b"n next")
    assert b"10/19 " in prior
    assert b"No matches" in palette(b"qQ?r!")
    frame(b"\r", b"No matches")
    assert frame(b"\x1b", b"n next") == prior
    assert b"Next match" in palette(b"match")
    frame(b"\x1b[B", b"2/2")
    resize(master, 3, 20)
    assert b"Previous match" in frame(b"", b"\x1b[3;1H")
    resize(master, 7, 100)
    frame(b"", b"2/2")
    assert frame(b"\x1b", b"n next") == prior
    palette(b"context")
    frame(b"\r", b"validateSession")
    frame(b"\x1b", b"n next")
    palette(b"help")
    frame(b"\r", b"Reader help")
    frame(b"\x1b", b"n next")
    assert frame(b"q", folder) == before
    palette(b"")
    send(master, b"\x04")


def help_views(master):
    def frame(key, marker, expected):
        if key:
            send(master, key)
        screen = until(master, marker).rsplit(b"\x1b[2J", 1)[-1]
        assert expected in screen, (key, screen)
        return screen

    close = b"Esc/? back"
    folder = b"p pin/unpin"
    listing = b"p unpin"
    frame(b"", folder, b"? help")
    before = frame(b"j", folder, b"\x1b[7m session.ts")
    frame(b"?", close, b"Folder help")
    assert frame(b"\x1b", folder, b"session.ts") == before
    frame(b"/?", b"0/0", b"No matches")
    frame(b"\x1b", folder, b"session.ts")
    frame(b"p", folder, b"* session.ts")
    pin = frame(b"P", listing, b"\x1b[7m* session.ts")
    frame(b"?", close, b"Pins help")
    assert frame(b"?", listing, b"* session.ts") == pin
    frame(b"\r", b"q folder", b"? help")
    frame(b"/?", "/?▏".encode(), b"3 Preview")
    frame(b"\x1b", b"q folder", b"session.ts")
    hit = frame(b"/const expiry\r", b"n next", b"10/19 ")
    frame(b"?", close, b"Reader help")
    frame(b"\x1b[6~", close, b"Functions")
    resize(master, 4, 20)
    frame(b"", b"\x1b[4;1H", b"Reader help")
    frame(b"G", close, b"prompt")
    frame(b"g", close, b"Find and jump")
    resize(master, 7, 100)
    frame(b"", b"\x1b[7;1H", b"Reader help")
    assert frame(b"?", b"n next", b"10/19 ") == hit
    frame(b"?", close, b"Reader help")
    frame(b"q", folder, b"\x1b[7m* session.ts")
    frame(b"?", close, b"Folder help")
    send(master, b"Q")


def pins(master, root):
    def frame(key, marker, expected):
        if key:
            send(master, key)
        screen = until(master, marker)
        assert expected in screen, (key, screen)
        assert b"\x1b]52" not in screen and b"\x07" not in screen

    folder = b"p pin/unpin   P pins"
    listing = b"p unpin   P/Esc back"
    frame(b"", folder, b"/ filter")
    frame(b"/S", "/S▏ 1/2".encode(), b"\x1b[7m src/")
    frame(b"\x1b[B", "/S▏ 2/2".encode(), b"\x1b[7m last")
    frame(b"\x1b", folder, b"\x1b[7m src/")
    frame("/R👩‍💻".encode(), "💻▏ 0/0".encode(), b"No matches")
    frame(b"\r", b"0/0", b"No matches")
    frame(b"\x7f", "/R▏ 1/1".encode(), b"\x1b[7m src/")
    resize(master, 2, 12)
    frame(b"", b"\x1b[2;1H\x1b[7m/R", b"src/")
    resize(master, 7, 100)
    frame(b"", b"Esc cancel", b"src/")
    frame(b"\r", folder, b"demo.py")
    source = root / "src/demo.py"
    frame(b"\r", b"q folder", b"first version")
    source.write_text("print('folder reload')\n")
    frame(b"r", b"Reloaded", b"folder reload")
    frame(b"q", folder, b"demo.py")
    frame(b"p", folder, b"\x1b[7m* demo.py")
    frame(b"h", folder, b"src/")
    frame(b"j", folder, b"\x1b[7m last")
    frame(b"P", listing, b"\x1b[7m* src/demo.py")
    frame(b"/RC/D", "/RC/D▏ 1/1".encode(), b"\x1b[7m* src/demo.py")
    source.write_text("print('fresh content')\n")
    frame(b"\r", b"q folder", b"fresh content")
    source.write_text("print('pin reload')\n")
    frame(b"r", b"Reloaded", b"pin reload")
    (root / ".glimpseignore").write_text("src/\n")
    source.write_text("print('excluded change')\n")
    frame(b"r", b"Cannot reload", b"pin reload")
    frame(b"q", folder, b"\x1b[7m last")
    frame(b"P", listing, b"src/demo.py")
    frame(b"/DEMO", "/DEMO▏ 1/1".encode(), b"src/demo.py")
    frame(b"\r", b"Cannot open", b"Pinned files")
    frame(b"\x1b", listing, b"src/demo.py")
    frame(b"p", listing, b"No pins yet")
    frame(b"\x1b", folder, b"\x1b[7m last")
    send(master, b"q")


def highlighting(master, color):
    def frame(key, marker):
        if key:
            send(master, key)
        screen = until(master, marker).rsplit(b"\x1b[2J", 1)[-1]
        if not color:
            assert not re.search(rb"\x1b\[(?:\d+;)*[349]\dm", screen), screen
        assert b"\x1b]52" not in screen and b"\x07" not in screen
        return screen

    frame(b"", b"1/4 ")
    source = frame(b"4", b"1/4 ")
    assert b"\\x1b]52;test\\x07" in source
    assert ("\x1b[35mreturn\x1b[39m".encode() in source) == color
    assert ("\x1b[32m'中👩‍💻'\x1b[39m".encode() in source) == color
    focus = frame(b"j", b"2/4 ")
    assert "\x1b[7m 2 │  return '中👩‍💻'".encode() in focus
    folded = frame(b"f", b"1/4 ")
    assert "▸ L1".encode() in folded and "👩‍💻".encode() not in folded
    found = frame(b"/return\r", b"n next")
    assert "return '中👩‍💻'".encode() in found
    assert (b"\x1b[33m 4 " if color else b"\x1b[4m 4 ") in found
    send(master, b"q")


def exercise(source, action):
    rows = 24 if action == "folding" else 7
    columns = 160 if action in ("quit", "interrupt", "terminate") else 100
    with session([sys.argv[1], source], rows, action in ("color", "shared_rust"), columns) as handles:
        master, slave, child, original = handles
        if action in ("color", "no_color"):
            highlighting(master, action == "color")
        elif action == "symbols":
            symbols(master)
        elif action == "evidence":
            evidence(master)
        elif action == "context":
            context(master)
        elif action == "callers":
            callers(master)
        elif action == "source_insights":
            source_insights(master)
        elif action == "call_paths":
            call_paths(master)
        elif action == "rust_calls":
            rust_calls(master)
        elif action == "rust":
            rust_reader(master)
        elif action == "python":
            python_reader(master, source.suffix == ".pyi")
        elif action == "preview_density":
            preview_density(master, source)
        elif action == "resume":
            resume_folder(master, source)
        elif action == "reload":
            reload_file(master, source)
        elif action == "reading_guide":
            reading_guide(master, source)
        elif action == "find":
            find_files(master, source)
        elif action == "workspace_symbols":
            workspace_symbols(master, source)
        elif action == "quick":
            quick_open(master, source)
        elif action == "palette":
            command_palette(master)
        elif action == "help":
            help_views(master)
        elif action == "pins":
            pins(master, source)
        elif action == "folder":
            browse(master)
        elif action == "line":
            go_to_line(master)
        elif action in ("shared_js", "shared_rust"):
            shared_rows(master, action == "shared_rust")
        elif action == "isolate":
            isolation(master)
        elif action == "folding":
            folding(master)
        elif action == "navigation":
            navigate(master)
        else:
            start = until(master, b"1/40")
            assert b"\x1b[?1049h" in start and b"\x1b[?25l" in start
            assert b"\x1b]52" not in start and b"\\x1b]52" in start
            assert b"\x1b[31m" not in start and b"\\x1b[31m" in start
            assert not termios.tcgetattr(slave)[3] & (termios.ECHO | termios.ICANON)
            if action == "quit":
                send(master, b"\x1b[B")
                until(master, b"2/40")
                send(master, b"\x1b[6~")
                until(master, b"7/40")
                send(master, "/等待\r".encode())
                until(master, b"25/40")
                send(master, b"n")
                until(master, b"39/40")
                send(master, b"N")
                until(master, b"25/40")
                resize(slave, 12, 64)
                until(master, b"\x1b[12;1H")
                send(master, b":3\r")
                until(master, b"3/40")
                send(master, b"u")
                until(master, b"25/40")
                send(master, b"G")
                until(master, b"40/40")
                send(master, b"q")
            elif action == "interrupt":
                send(master, b"\x03")
            else:
                child.send_signal(signal.SIGTERM)
        end = until(master, b"\x1b[?1049l")
        assert b"\x1b[?25h" in end
        assert child.wait(timeout=3) == 0
        assert termios.tcgetattr(slave) == original


def queued_output(source):
    with session([sys.argv[1], source], 24) as handles:
        master, slave, child, original = handles
        until(master, b" 1/19 ")
        send(master, b"4")
        until(master, b" 1/19 ")
        send(master, b"f")
        screen = until(master, b" 1/19 ", partial=True)
        assert "▸ L1–4".encode() in screen
        child.terminate()
        assert child.wait(timeout=3) == 0
        assert termios.tcgetattr(slave) == original
        assert b"\x1b[?25h" in until(master, b"\x1b[?1049l")


def stalled_child():
    program = """
import signal
import tty

tty.setraw(0)
signal.signal(signal.SIGTERM, signal.SIG_IGN)
print("ready", flush=True)
signal.pause()
"""
    with session([sys.executable, "-c", program]) as handles:
        master, _, child, _ = handles
        until(master, b"ready", partial=True)
        try:
            until(master, b"never", timeout=0.1)
        except TimeoutError:
            pass
        else:
            raise AssertionError("Stalled PTY read did not time out")
        try:
            send(master, b"x" * 65536, timeout=0.1)
        except TimeoutError:
            pass
        else:
            raise AssertionError("Stalled PTY write did not time out")
    assert child.returncode == -signal.SIGKILL


if len(sys.argv) == 2:
    sys.exit(supervise())
if len(sys.argv) != 3 or sys.argv[2] != "--pty-worker":
    sys.exit("Usage: python3 tests/terminal.py <glimpse-terminal>")


stalled_child()
print("stalled PTY timed out and unresponsive child reaped")


with tempfile.TemporaryDirectory() as directory:
    path = Path(directory) / "demo\x1b]52;sample\x07.ts"
    content = "\n".join(
        "等待" if i in (25, 39) else f"line {i} \x1b[31m"
        for i in range(1, 41)
    ).encode()
    path.write_bytes(content)
    for action in ("quit", "interrupt", "terminate"):
        exercise(path, action)
        assert path.read_bytes() == content
        print(f"{action} passed, terminal restored and source unchanged")


    for ext in ("js", "ts", "py"):
        sample = Path(directory) / f"highlight.{ext}"
        header, closing, comment = ("def demo():", "", "#") if ext == "py" else ("function demo() {", "}", "//")
        content = f"{header}\n  return '中👩‍💻'\n{closing}{comment} \x1b]52;test\x07\n{comment} return\n".encode()
        sample.write_bytes(content)
        for action in ("color", "no_color"):
            exercise(sample, action)
            assert sample.read_bytes() == content
        print(f"{ext} highlighting, NO_COLOR, focus, folding and search passed")

    rust = Path(directory) / "reader.rs"
    rust_fixture = Path(__file__).parent / "fixtures/reader.rs"
    rust.write_bytes(rust_fixture.read_bytes())
    exercise(rust, "rust")
    assert rust.read_bytes() == rust_fixture.read_bytes()
    print("Rust levels, method folds, Unicode picker and return passed, terminal restored")

    code = ("fn run() -> i32 {\n    let x = 3;\n    return twice(x);\n}\n"
            "fn twice(x: i32) -> i32 {\n    x * 2\n}\nfn second() { twice(2); }\n").encode()
    calls_file = Path(directory) / "calls.rs"
    calls_file.write_bytes(code)
    exercise(calls_file, "rust_calls")
    assert calls_file.read_bytes() == code
    print("Rust direct calls, context, caller selection and hidden-site return passed")

    insights_file = Path(directory) / "insights.ts"
    code = ("async function run(ok: boolean) {\n    if (!ok) { return; }\n"
            "    const x = await first();\n    return await second(x);\n}\n").encode()
    insights_file.write_bytes(code)
    exercise(insights_file, "source_insights")
    assert insights_file.read_bytes() == code
    print("source insights, guard, consecutive awaits, resize, cancellation and return passed")

    paths_file = Path(directory) / "paths.rs"
    code = ("fn start() {\n    step();\n}\nfn step() {\n    leaf();\n"
            "    start(); other();\n}\nfn leaf() {}\n").encode()
    paths_file.write_bytes(code)
    exercise(paths_file, "call_paths")
    assert paths_file.read_bytes() == code
    print("two-hop call paths, cycle, partial results, resize, cancellation and return passed")

    symbols_file = Path(directory) / "symbols.py"
    content = b"def start():\n    return 'origin'\ndef quick():\n    return 1\ndef quick():\n    return 2\n"
    symbols_file.write_bytes(content)
    exercise(symbols_file, "symbols")
    assert symbols_file.read_bytes() == content
    print("symbol filtering, cancellation, duplicates, resize and return passed")

    fixture = Path(__file__).resolve().parents[3] / "tests/fixtures/reader/session.ts"
    source = Path(directory) / "session.ts"
    source.write_bytes(fixture.read_bytes())
    exercise(source, "navigation")
    assert source.read_bytes() == fixture.read_bytes()
    print("reader back, forward, palette and branch invalidation passed, terminal restored and fixture copy unchanged")

    density = Path(directory) / "density"
    density.mkdir()
    body = b"function read() {\n first();\n second();\n third();\n fourth();\n last();\n}\n"
    for name in ("a.js", "b.js"):
        (density / name).write_bytes(body)
    exercise(density, "preview_density")
    assert (density / "a.js").read_bytes() == body
    assert (density / "b.js").read_bytes() == body.replace(b"fourth", b"updated")
    print("Preview density, folds, search, file switching, resume and reload passed")

    resume = Path(directory) / "resume"
    (resume / "src").mkdir(parents=True)
    (resume / "src/session.ts").write_bytes(fixture.read_bytes())
    exercise(resume, "resume")
    assert (resume / "src/session.ts").read_bytes() == fixture.read_bytes()
    print("folder, pin and Quick Open resume, search priority, changed files and reload passed")

    exercise(source, "line")
    assert source.read_bytes() == fixture.read_bytes()
    print("line prompt, folded jump and return passed, terminal restored and fixture copy unchanged")

    exercise(source, "context")
    assert source.read_bytes() == fixture.read_bytes()
    print("function context, both call directions, resize, cancellation and return passed")

    syntax = Path(directory) / "syntax.rs"
    code = ("async fn run() {\n    if ok { return; }\n    fake!(return);\n"
            "    中().await; // \x1b]52;bad\x07\n    finish();\n}\n").encode()
    syntax.write_bytes(code)
    exercise(syntax, "evidence")
    assert syntax.read_bytes() == code
    print("syntax evidence, narrow selection, hidden await and outline return passed")

    queued_output(source)
    print("SIGTERM with unread fold output passed, terminal restored")
    for suffix, action, code in [
        ("js", "shared_js", "const other=1; function foo(){return 3;} const unrelated=2;"),
        ("rs", "shared_rust", "impl 中 { pub fn café(&self) -> usize {\r\n    42\r\n} } // outside"),
    ]:
        shared = Path(directory) / f"shared.{suffix}"
        shared.write_bytes(code.encode())
        exercise(shared, action)
        assert shared.read_bytes() == code.encode()
    print("shared-row isolation, Unicode search offsets and syntax colors passed, terminal restored")
    exercise(source, "isolate")
    assert source.read_bytes() == fixture.read_bytes()
    print("isolated reading, scoped search, resize, precise return and quit passed, terminal restored")
    exercise(source, "folding")
    assert source.read_bytes() == fixture.read_bytes()
    print("manual folding passed, terminal restored and fixture copy unchanged")

    find = Path(directory) / "find"
    (find / "here").mkdir(parents=True)
    (find / "src").mkdir()
    (find / "here/first").write_text("needle")
    (find / "here/second").write_text("second")
    (find / "other").write_text("Needle")
    (find / "hidden").write_text("Needle")
    (find / ".glimpseignore").write_text("hidden")
    (find / "binary").write_bytes(b"Needle\x00")
    reader = "def test():\n    a = 1\n    b = 2\n    message = 'Needle'\n    return message\n"
    (find / "src/reader.py").write_text(reader)
    exercise(find, "find")
    assert (find / "src/reader.py").read_text() == reader
    print("Find in Files, partial results, stale match, hidden line and return passed, terminal restored")

    symbols_root = Path(directory) / "workspace-symbols"
    (symbols_root / "here").mkdir(parents=True)
    (symbols_root / "src").mkdir()
    (symbols_root / "here/first").write_text("first")
    (symbols_root / "here/second").write_text("second")
    (symbols_root / "a.rs").write_text("fn Needle() {}")
    (symbols_root / "broken.ts").write_text("function Needle(")
    (symbols_root / "hidden.js").write_text("function Needle() {}")
    (symbols_root / ".glimpseignore").write_text("hidden.js")
    decorated = "# Needle\n@trace\ndef Needle():\n    pass\n"
    (symbols_root / "src/reader.py").write_text(decorated)
    exercise(symbols_root, "workspace_symbols")
    assert (symbols_root / "src/reader.py").read_text() == decorated
    print("workspace symbols, partial results, stale rejection, decorated jump and return passed")

    quick = Path(directory) / "quick"
    for name in ("here/first", "here/second", "other/find.py", "other/next.py"):
        source_path = quick / name
        source_path.parent.mkdir(parents=True, exist_ok=True)
        source_path.write_text("visible_text = 1")
    exercise(quick, "quick")
    print("Quick Open, cancellation, exclusions, resize and return passed, terminal restored")

    reading = Path(directory) / "reading-guide"
    (reading / "here").mkdir(parents=True)
    (reading / "src").mkdir()
    for name in ("here/first", "here/second", "main.js", "src/main.ts", "src/session.ts"):
        (reading / name).write_text("const visible_text = 42;\n")
    (reading / ".glimpseignore").write_text("main.js\n")
    (reading / "README.md").write_text("# Atlas\n\nAtlas checks sessions.\n")
    exercise(reading, "reading_guide")
    print("Reading guide, help, cancellation, resize, changed rules and return passed, terminal restored")

    guide = Path(directory) / "help"
    guide.mkdir()
    (guide / "a.txt").write_text("first")
    (guide / "session.ts").write_bytes(fixture.read_bytes())
    exercise(guide, "palette")
    assert (guide / "session.ts").read_bytes() == fixture.read_bytes()
    print("Command palette, prompt routing, resize, cancellation and terminal restoration passed")
    exercise(guide, "help")
    assert (guide / "session.ts").read_bytes() == fixture.read_bytes()
    print("reader, folder and pin help, prompts, scrolling and return passed, terminal restored")

    local = Path(directory) / "calls.ts"
    content = (b'function alpha() {\n  return target("\x1b]52;safe\x07")\n}\n'
               b'function beta() {\n  return target("second")\n}\n'
               b'function target(value) {\n  return value\n}\n')
    local.write_bytes(content)
    exercise(local, "callers")
    assert local.read_bytes() == content
    print("callers passed, terminal restored and source unchanged")

    sample = (Path(__file__).parent / "fixtures/reader.py").read_bytes()
    for suffix in (".py", ".pyi"):
        python_source = Path(directory) / ("reader" + suffix)
        python_source.write_bytes(sample)
        exercise(python_source, "python")
        assert python_source.read_bytes() == sample
        print(f"{suffix} reading passed, terminal restored and source unchanged")

    root = Path(directory) / "folder"
    src = root / "src"
    src.mkdir(parents=True)
    (root / "examples").mkdir()
    (root / "examples/other.js").write_text("function other() {\n  return 42\n}\n")
    (root / "node_modules").mkdir()
    (root / ".gitignore").write_text("ignored*\n")
    (root / "alias").symlink_to(source)
    (root / ".glimpseignore").write_text("src/hide.ts\nexcluded/\n")
    (root / "excluded").mkdir()
    (src / ".ignore").write_text("!hide.ts\n")
    (src / "hide.ts").write_text("hidden")
    (src / "ignored.ts").write_text("ignored")
    (src / "bad\x1b]52;test\x07").write_bytes(b"\x00")
    (src / "session.ts").write_bytes(fixture.read_bytes())
    exercise(root, "folder")
    assert (src / "session.ts").read_bytes() == fixture.read_bytes()
    print("folder traversal and selection passed, terminal restored and source unchanged")

    direct = Path(directory) / "reload.js"
    direct.write_text("function before() {\n  return 10\n}\n")
    exercise(direct, "reload")
    assert direct.read_text() == "replacement" and direct.with_suffix(".old").read_text() == "short"
    print("direct reload, invalid data, stale identity and viewer reset passed, terminal restored")

    pinned = Path(directory) / "pins"
    (pinned / "src").mkdir(parents=True)
    (pinned / "src/demo.py").write_text("print('first version')\n")
    (pinned / "last").write_text("last")
    exercise(pinned, "pins")
    assert (pinned / "src/demo.py").read_text() == "print('excluded change')\n"
    assert (pinned / ".glimpseignore").read_text() == "src/\n"
    print("folder and pin filtering, explicit reloads, exclusions and selection passed, terminal restored")
