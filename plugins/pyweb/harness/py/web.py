"""`ctx` for the FastAPI and Flask steps: a test client that never raises,
requests side by side on one event loop, and the SQL that was sent."""

import asyncio
import json
import threading
import time
from contextlib import contextmanager

import lab
from web_sent import Sent


class WebCtx(lab.Ctx):
    def client(self, app, quiet=False, **options):
        """FastAPI's TestClient. An exception in the app becomes a 500 that remembers it."""
        from fastapi.testclient import TestClient
        from httpx2 import Response

        ctx = self

        class Client(TestClient):
            def request(self, method, url, **kwargs):
                try:
                    res = super().request(method, url, **kwargs)
                except (Exception, SystemExit) as err:
                    res = Response(500, text="Internal Server Error")
                    res.lab_error = f"your code raised {lab.describe(err)}"
                if not quiet:
                    ctx.show_json(f"{method} {url}", getattr(res, "lab_error", None) or lab.body(res), res.status_code)
                return res

        client = Client(app, **options)
        client.__enter__()  # one event loop for all requests: a new one for each costs 15-30 ms
        return client

    def flask_client(self, app):
        """Flask's test client, with the same answers as the FastAPI one."""
        ctx = self
        app.testing = True  # an exception in a view comes out, with its line

        class Answer:
            def __init__(self, res=None, error=None):
                self.status_code = res.status_code if res else 500
                self.headers = res.headers if res else {}
                self.text = res.get_data(as_text=True) if res else "Internal Server Error"
                if error:
                    self.lab_error = error

            def json(self):
                return json.loads(self.text)

        class Client:
            def __getattr__(self, method):
                def send(path, **kwargs):
                    try:
                        res = Answer(app.test_client().open(path, method=method.upper(), **kwargs))
                    except (Exception, SystemExit) as err:
                        res = Answer(error=f"your code raised {lab.describe(err)}")
                    shown = getattr(res, "lab_error", None) or lab.body(res)
                    ctx.show_json(f"{method.upper()} {path}", shown, res.status_code)
                    return res

                return send

        return Client()

    def app(self, *names, file=None, attribute="app"):
        """Loads the learner's module and returns it, or None after one red line."""
        return self.load(attribute, *names, file=file)

    def together(self, app, paths, method="GET", seconds=5, **kwargs):
        """Sends requests at the same moment on one event loop, as a server does.

        Returns (responses, seconds, longest gap in which the loop could do nothing else).
        """
        from httpx2 import ASGITransport, AsyncClient, Response

        gap = 0.0

        async def beat():
            nonlocal gap
            while True:
                before = time.perf_counter()
                await asyncio.sleep(0.005)
                gap = max(gap, time.perf_counter() - before)

        async def go():
            heart = asyncio.create_task(beat())
            await asyncio.sleep(0)
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:

                async def ask(path):
                    try:
                        return await client.request(method, path, **kwargs)
                    except Exception as err:
                        res = Response(500, text="Internal Server Error")
                        res.lab_error = f"your code raised {lab.describe(err)}"
                        return res

                started = time.perf_counter()
                out = await asyncio.gather(*[ask(p) for p in paths])
                took = time.perf_counter() - started
            await asyncio.sleep(0.01)  # let the heart see the last gap
            heart.cancel()
            return out, took

        out, took = self.settle(go(), seconds)
        return out, took, gap

    def on_loop_thread(self):
        """Is this line running on a thread that runs an event loop?"""
        try:
            asyncio.get_running_loop()
            return True
        except RuntimeError:
            return False

    @contextmanager
    def sql(self, engine, show=None):
        """Collects the SQL an engine sends inside the block."""
        from sqlalchemy import event

        sent = Sent()
        lock = threading.Lock()

        def before(conn, cursor, statement, parameters, context, executemany):
            with lock:
                sent.all.append(" ".join(statement.split()))

        event.listen(engine, "before_cursor_execute", before)
        try:
            yield sent
        finally:
            event.remove(engine, "before_cursor_execute", before)
            if show:
                self.show_text(f"{show}: {len(sent.all)} statements\n" + "\n".join(s[:200] for s in sent.all[:12]))
