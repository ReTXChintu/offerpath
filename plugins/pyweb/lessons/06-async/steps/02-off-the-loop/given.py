# ==== file: vendors.py ====
"""Two clients for outside services. CALLS notes how each call was made."""

import asyncio
import threading
import time

CALLS = []
MAIN = threading.main_thread()


def _on_a_loop():
    try:
        asyncio.get_running_loop()
        return True
    except RuntimeError:
        return False


def fetch_score(job_id: int) -> int:
    """Blocking, like most SDKs."""
    call = {"what": "score", "blocks_loop": _on_a_loop(), "start": time.perf_counter()}
    CALLS.append(call)
    time.sleep(0.12)
    call["end"] = time.perf_counter()
    return 60 + job_id


async def fetch_salary(job_id: int) -> int:
    """Async: await it."""
    call = {"what": "salary", "loop": id(asyncio.get_running_loop()), "start": time.perf_counter()}
    CALLS.append(call)
    await asyncio.sleep(0.12)
    call["end"] = time.perf_counter()
    return 1000 * job_id
