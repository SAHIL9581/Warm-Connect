import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import get_settings
from app.deps import ApiError
from app.engine.ledger import LedgerError
from app.routers import core, missions, needs, pledges, volunteers
from app.store import ConflictError

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
log = logging.getLogger("warmconnect")

app = FastAPI(title="WarmConnect API", version="1.0.0",
              description="Intelligent winter relief network: WVI, AI intake, allocation, trust ledger.")

origins = [o.strip() for o in get_settings().allowed_origin.split(",") if o.strip()]
# Also on Lambda: the catch-all ANY /{proxy+} route sends browser preflight (OPTIONS)
# requests to the app, so the app must answer them with 200 or every POST fails.
# API Gateway still applies its own CORS configuration to the responses.
app.add_middleware(CORSMiddleware, allow_origins=origins or ["*"], allow_methods=["*"],
                   allow_headers=["content-type", "x-coordinator-key"])

for r in (core, needs, pledges, volunteers, missions):
    app.include_router(r.router)


def _err(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message}})


@app.exception_handler(ApiError)
async def api_error(_: Request, e: ApiError):
    return _err(e.status, e.code, e.message)


@app.exception_handler(LedgerError)
async def ledger_error(_: Request, e: LedgerError):
    return _err(e.status, e.code, e.message)


@app.exception_handler(ConflictError)
async def conflict(_: Request, e: ConflictError):
    return _err(409, "conflict", "Someone else changed this just now. Refresh and try again.")


@app.exception_handler(RequestValidationError)
async def validation(_: Request, e: RequestValidationError):
    first = e.errors()[0] if e.errors() else {}
    where = ".".join(str(p) for p in first.get("loc", [])[1:])
    return _err(422, "invalid_input", f"{where}: {first.get('msg', 'invalid input')}".strip(": "))


@app.exception_handler(StarletteHTTPException)
async def http_error(_: Request, e: StarletteHTTPException):
    return _err(e.status_code, "http_error", str(e.detail))


@app.exception_handler(Exception)
async def unhandled(_: Request, e: Exception):
    log.exception("unhandled error")
    return _err(500, "internal_error", "Something went wrong on our side. Please try again.")
