# ==== file: vendors.py ====
import asyncio
import time

CALLS = []


class VendorError(Exception):
    pass


def _call(what):
    try:
        asyncio.get_running_loop()
        blocks = True
    except RuntimeError:
        blocks = False
    call = {"what": what, "blocks_loop": blocks, "start": time.perf_counter()}
    CALLS.append(call)
    time.sleep(0.12)
    call["end"] = time.perf_counter()


def fetch_price(city: str) -> int:
    _call("price")
    return len(city) * 100


def fetch_weather(city: str) -> str:
    _call("weather")
    if city == "atlantis":
        raise VendorError("no such city")
    return "sunny"
