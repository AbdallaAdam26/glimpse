import fcntl
import os
from pathlib import Path
import pty
import re
import select
import signal
import struct
import subprocess
import sys
import tempfile
import termios
import time


def resize(fd, rows, columns):
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, columns, 0, 0))


def until(fd, marker):
    result = bytearray()
    deadline = time.monotonic() + 4
    while marker not in result:
        remaining = deadline - time.monotonic()
        if remaining <= 0 or not select.select([fd], [], [], remaining)[0]:
            raise AssertionError((marker, result[-400:]))
        result.extend(os.read(fd, 65536))
    return result


def navigate(master):
    def frame(key, line, expected):
        if key:
            os.write(master, key)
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
    frame(b"4", 3, "4 Source")
    frame(b"1", 3, "1 Outline")
    frame(b"/const expiry\r", 10, "const expiry = session.expiresAt")
    os.write(master, b"q")


def go_to_line(master):
    def frame(key, marker, expected):
        if key:
            os.write(master, key)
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
    os.write(master, b"q")


def folding(master):
    def frame(key, line, expected, hidden=()):
        if key:
            os.write(master, key)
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
    os.write(master, b"q")


def symbols(master):
    def frame(key, marker, expected):
        if key:
            os.write(master, key)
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
    os.write(master, b"q")


def context(master):
    def frame(key, marker, expected):
        if key:
            os.write(master, key)
        screen = until(master, marker.encode()).rsplit(b"\x1b[2J", 1)[-1].decode()
        assert expected in screen, (key, screen)
        return screen

    frame(b"", "i context", "3 Preview")
    frame(b"1", "1/19 ", "1 Outline")
    frame(b"/const expiry\r", "10/19 ", "const expiry =")
    screen = frame(b"i", "1/2   Enter", "L6–13  function validateSession")
    assert "in  L3:10  requireAuth" in screen and "out L7:19  readCache" in screen
    resize(master, 3, 12)
    frame(b"", "1/2   Enter", "in  L3:10")
    frame(b"\x1b[B", "2/2   Enter", "out L7:19")
    resize(master, 7, 100)
    frame(b"", "2/2   Enter", "readCache")
    frame(b"\x1b", "n next", "10/19   /const expiry")
    frame(b"i", "1/2   Enter", "requireAuth")
    frame(b"\r", "3/19 ", "return validateSession(")
    frame(b"u", "10/19 ", "const expiry =")
    frame(b"iG", "2/2   Enter", "out L7:19")
    frame(b"\r", "7/19 ", "const session = readCache")
    frame(b"u", "10/19 ", "const expiry =")
    os.write(master, b"q")


def callers(master):
    def frame(key, marker, expected):
        if key:
            os.write(master, key)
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
    os.write(master, b"q")


def python_reader(master, stub):
    def frame(key, line, expected, hidden=None):
        if key:
            os.write(master, key)
        screen = until(master, f" {line}/21 ".encode()).rsplit(b"\x1b[2J", 1)[-1].decode()
        assert expected in screen, (key, screen)
        assert not hidden or hidden not in screen, (key, screen)

    frame(b"", 1, "3 Preview", "message = prefix")
    frame(b"1", 1, "fetch  L1–9", "method")
    frame(b"]", 11, "format_label  L11–12")
    if stub:
        os.write(master, b"i")
        until(master, b"No resolved local calls")
        frame(b"i", 11, "format_label")
        os.write(master, b"c")
        until(master, b"No resolved local callers")
    else:
        os.write(master, b"c")
        assert b"L9:12  fetch" in until(master, b"1/1   Enter")
        frame(b"\r", 9, "return format_label(message)")
        frame(b"\x7f", 11, "format_label  L11–12")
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
    os.write(master, b"q")


def browse(master):
    def frame(key, marker, expected):
        if key:
            os.write(master, key)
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
    os.write(master, b"q")


def pins(master, root):
    def frame(key, marker, expected):
        if key:
            os.write(master, key)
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
    frame(b"p", folder, b"\x1b[7m* demo.py")
    frame(b"h", folder, b"src/")
    frame(b"j", folder, b"\x1b[7m last")
    frame(b"P", listing, b"\x1b[7m* src/demo.py")
    frame(b"/RC/D", "/RC/D▏ 1/1".encode(), b"\x1b[7m* src/demo.py")
    source = root / "src/demo.py"
    source.write_text("print('fresh content')\n")
    frame(b"\r", b"q folder", b"fresh content")
    frame(b"q", folder, b"\x1b[7m last")
    frame(b"P", listing, b"src/demo.py")
    frame(b"/DEMO", "/DEMO▏ 1/1".encode(), b"src/demo.py")
    (root / ".glimpseignore").write_text("src/\n")
    frame(b"\r", b"Cannot open", b"Pinned files")
    frame(b"\x1b", listing, b"src/demo.py")
    frame(b"p", listing, b"No pins yet")
    frame(b"\x1b", folder, b"\x1b[7m last")
    os.write(master, b"q")


def highlighting(master, color):
    def frame(key, marker):
        if key:
            os.write(master, key)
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
    os.write(master, b"q")


def exercise(source, action):
    master, slave = pty.openpty()
    try:
        resize(slave, 24 if action == "folding" else 7, 100)
        original = termios.tcgetattr(slave)
        with subprocess.Popen(
            [sys.argv[1], source], stdin=slave, stdout=slave, stderr=slave,
            env={**os.environ, "TERM": "xterm-256color", "NO_COLOR": "" if action == "color" else "1"},
        ) as child:
            try:
                if action in ("color", "no_color"):
                    highlighting(master, action == "color")
                elif action == "symbols":
                    symbols(master)
                elif action == "context":
                    context(master)
                elif action == "callers":
                    callers(master)
                elif action == "python":
                    python_reader(master, source.suffix == ".pyi")
                elif action == "pins":
                    pins(master, source)
                elif action == "folder":
                    browse(master)
                elif action == "line":
                    go_to_line(master)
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
                        os.write(master, b"\x1b[B")
                        until(master, b"2/40")
                        os.write(master, b"\x1b[6~")
                        until(master, b"7/40")
                        os.write(master, "/等待\r".encode())
                        until(master, b"25/40")
                        os.write(master, b"n")
                        until(master, b"39/40")
                        os.write(master, b"N")
                        until(master, b"25/40")
                        resize(slave, 12, 64)
                        until(master, b"\x1b[12;1H")
                        os.write(master, b":3\r")
                        until(master, b"3/40")
                        os.write(master, b"u")
                        until(master, b"25/40")
                        os.write(master, b"G")
                        until(master, b"40/40")
                        os.write(master, b"q")
                    elif action == "interrupt":
                        os.write(master, b"\x03")
                    else:
                        child.send_signal(signal.SIGTERM)
                end = until(master, b"\x1b[?1049l")
                assert b"\x1b[?25h" in end
                assert child.wait(timeout=3) == 0
                assert termios.tcgetattr(slave) == original
            finally:
                if child.poll() is None:
                    child.terminate()
                    child.wait(timeout=4)
    finally:
        os.close(master)
        os.close(slave)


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
    print("reader navigation passed, terminal restored and fixture copy unchanged")

    exercise(source, "line")
    assert source.read_bytes() == fixture.read_bytes()
    print("line prompt, folded jump and return passed, terminal restored and fixture copy unchanged")

    exercise(source, "context")
    assert source.read_bytes() == fixture.read_bytes()
    print("function context, both call directions, resize, cancellation and return passed")

    exercise(source, "folding")
    assert source.read_bytes() == fixture.read_bytes()
    print("manual folding passed, terminal restored and fixture copy unchanged")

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

    pinned = Path(directory) / "pins"
    (pinned / "src").mkdir(parents=True)
    (pinned / "src/demo.py").write_text("print('first version')\n")
    (pinned / "last").write_text("last")
    exercise(pinned, "pins")
    assert (pinned / "src/demo.py").read_text() == "print('fresh content')\n"
    assert (pinned / ".glimpseignore").read_text() == "src/\n"
    print("folder and pin filtering, fresh reads, exclusions and selection passed, terminal restored")
