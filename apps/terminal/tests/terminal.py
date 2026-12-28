import fcntl
import os
from pathlib import Path
import pty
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


def exercise(source, action):
    master, slave = pty.openpty()
    try:
        resize(slave, 7, 100)
        original = termios.tcgetattr(slave)
        with subprocess.Popen(
            [sys.argv[1], source], stdin=slave, stdout=slave, stderr=slave,
            env={**os.environ, "TERM": "xterm-256color"},
        ) as child:
            try:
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
