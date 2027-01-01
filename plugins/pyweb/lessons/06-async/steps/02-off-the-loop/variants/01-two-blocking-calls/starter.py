import asyncio

from fastapi import FastAPI
from fastapi.concurrency import run_in_threadpool

from vendors import VendorError, fetch_price, fetch_weather

# Both functions block. fetch_weather can raise VendorError.
app = FastAPI()


@app.get("/trip/{city}")
async def trip(city: str):
    return {"price": fetch_price(city), "weather": fetch_weather(city)}
