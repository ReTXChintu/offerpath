# ==== file: model.py ====
"""A stand-in for a language model that answers piece by piece."""

import asyncio
from collections.abc import AsyncIterator

LOG = []
STOPPED = []


class ModelError(Exception):
    pass


async def stream(job_id: int) -> AsyncIterator[str]:
    try:
        for n, text in enumerate(["A backend ", "role in ", "Pune, ", "hybrid."], start=1):
            await asyncio.sleep(0.01)
            if job_id == 13 and n == 3:
                raise ModelError("overloaded")
            LOG.append(f"made {n}")
            yield text
    finally:
        STOPPED.append(job_id)
