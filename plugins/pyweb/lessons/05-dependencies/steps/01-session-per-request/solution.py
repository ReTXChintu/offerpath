from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException

from db import Session

# db.Session has add(), commit(), rollback() and close().
app = FastAPI()


def get_session():
    session = Session()
    try:
        yield session
        session.commit()
    except BaseException:
        session.rollback()
        raise
    finally:
        session.close()


# "function": commit before the response is sent, so a failed commit is a 500.
SessionDep = Annotated[Session, Depends(get_session, scope="function")]


@app.post("/jobs", status_code=201)
def create_job(title: str, session: SessionDep):
    session.add({"title": title})
    if title == "duplicate":
        raise HTTPException(status_code=409, detail="You already saved this job")
    if title == "crash":
        raise ValueError("a bug in the route")
    return {"title": title}
