from contextlib import contextmanager, suppress
import fcntl
import os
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


def send(fd, data, timeout=4):
    deadline = time.monotonic() + timeout
    pending = memoryview(data)
    while pending:
        remaining = deadline - time.monotonic()
        if remaining <= 0 or not select.select([], [fd], [], remaining)[1]:
            raise TimeoutError(f"PTY write stalled with {len(pending)} bytes pending")
        try:
            count = os.write(fd, pending)
        except BlockingIOError:
            continue
        if not count:
            raise EOFError("PTY closed during write")
        pending = pending[count:]


def until(fd, marker, timeout=4, *, partial=False):
    result = bytearray()
    deadline = time.monotonic() + timeout
    while marker not in result or not (partial or result.endswith((b"\x1b[0m", b"\x1b[?1049l"))):
        remaining = deadline - time.monotonic()
        if remaining <= 0 or not select.select([fd], [], [], remaining)[0]:
            raise TimeoutError(f"PTY waiting for {marker!r}, tail {result[-400:]!r}")
        try:
            chunk = os.read(fd, 1 if partial else 65536)
        except BlockingIOError:
            continue
        if not chunk:
            raise EOFError(f"PTY closed waiting for {marker!r}")
        result.extend(chunk)
        if len(result) > 2**20:
            raise AssertionError(f"Excessive PTY output waiting for {marker!r}")
    return result


@contextmanager
def session(argv, rows=7, color=False, columns=100):
    master, slave = pty.openpty()
    try:
        os.set_blocking(master, False)
        resize(slave, rows, columns)
        original = termios.tcgetattr(slave)
        child = subprocess.Popen(
            argv, stdin=slave, stdout=slave, stderr=slave,
            env={**os.environ, "TERM": "xterm-256color", "NO_COLOR": "" if color else "1"},
        )
        try:
            yield master, slave, child, original
        finally:
            if child.poll() is None:
                child.terminate()
                try:
                    child.wait(timeout=0.5)
                except subprocess.TimeoutExpired:
                    child.kill()
                    child.wait(timeout=2)
    finally:
        os.close(master)
        os.close(slave)


def supervise(timeout=90):
    def stop(signum, _frame):
        raise SystemExit(128 + signum)

    with tempfile.TemporaryDirectory() as root:
        worker = subprocess.Popen(
            [sys.executable, "-B", "-u", *sys.argv, "--pty-worker"],
            start_new_session=True, env={**os.environ, "TMPDIR": root},
        )
        previous = signal.signal(signal.SIGTERM, stop)
        try:
            return worker.wait(timeout=timeout)
        except BaseException:
            with suppress(ProcessLookupError):
                os.killpg(worker.pid, signal.SIGKILL)
            worker.wait(timeout=2)
            raise
        finally:
            signal.signal(signal.SIGTERM, previous)
