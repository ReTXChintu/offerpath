import asyncio

from fastapi import FastAPI
from fastapi.concurrency import run_in_threadpool

from vendors import VendorError, fetch_price, fetch_weather

# Both functions block. fetch_weather can raise VendorError.
app = FastAPI()


def weather_or_none(city: str) -> str | None:
    try:
        return fetch_weather(city)
    except VendorError:
        return None


@app.get("/trip/{city}")
async def trip(city: str):
    price, weather = await asyncio.gather(
        run_in_threadpool(fetch_price, city),
        run_in_threadpool(weather_or_none, city),
    )
    return {"price": price, "weather": weather}
