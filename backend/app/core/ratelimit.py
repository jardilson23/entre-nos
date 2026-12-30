"""Limite simples de tentativas de login (em memória, por processo).
Suficiente para a v1 com 1 instância; com várias instâncias troque por Redis."""
import time
from collections import defaultdict, deque

WINDOW_SECONDS = 15 * 60
MAX_FAILURES = 5
_failures: dict[str, deque] = defaultdict(deque)


def _prune(key: str) -> deque:
    q = _failures[key]
    cutoff = time.monotonic() - WINDOW_SECONDS
    while q and q[0] < cutoff:
        q.popleft()
    return q


def is_blocked(key: str) -> bool:
    return len(_prune(key)) >= MAX_FAILURES


def register_failure(key: str) -> None:
    _prune(key).append(time.monotonic())


def clear(key: str) -> None:
    _failures.pop(key, None)


def reset_all() -> None:
    _failures.clear()
