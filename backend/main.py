import asyncio
import secrets
from dataclasses import dataclass, field
from io import BytesIO
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .archives import MAX_FILE, analyze_archive, label
from .dependencies import Inventory, build_inventory, simulate
from .i18n import locale, select_language, tr
from .models import Issue, Mod, Profile
from .reports import markdown

MAX_FILES = 800
MAX_MODS = 1800
MAX_RELATIONS = 16_000
MAX_INPUT_ISSUES = 2000
FRONTEND = Path(__file__).resolve().parents[1] / "frontend" / "dist"


@dataclass
class Intake:
    id: str
    profile: Profile
    files: int = 0
    relations: int = 0
    mods: list[Mod] = field(default_factory=list)
    issues: list[Issue] = field(default_factory=list)


async def read_limited(request: Request, limit: int) -> tuple[BytesIO, int]:
    length = request.headers.get("content-length")
    if length and (not length.isascii() or not length.isdecimal() or len(length) > 12 or int(length) > limit):
        raise HTTPException(413, tr("La taille de la requête dépasse la limite."))
    result = BytesIO()
    size = 0
    try:
        async with asyncio.timeout(180):
            async for chunk in request.stream():
                size += len(chunk)
                if size > limit:
                    raise HTTPException(413, tr("La taille de la requête dépasse la limite."))
                result.write(chunk)
    except TimeoutError:
        raise HTTPException(408, tr("Le transfert local a expiré.")) from None
    result.seek(0)
    return result, size


def create_app() -> FastAPI:
    app = FastAPI(title="MODSCOPE", version="0.1.0", docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"], www_redirect=False)
    gate = asyncio.Lock()
    intake: Intake | None = None
    current: Inventory | None = None

    @app.middleware("http")
    async def local_requests(request: Request, call_next):
        token = locale.set(select_language(request.headers.get("x-modscope-language", "fr")))
        try:
            return await local_response(request, call_next)
        finally:
            locale.reset(token)

    async def local_response(request: Request, call_next):
        if request.url.path.startswith("/api/"):
            origin = request.headers.get("origin")
            same_origin = f"{request.url.scheme}://{request.headers.get('host', '')}"
            if request.headers.get("x-modscope") != "local" or (origin is not None and origin != same_origin):
                return JSONResponse({"detail": tr("Cette requête doit provenir de MODSCOPE sur localhost.")}, status_code=403)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
            "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
        )
        if request.url.path.startswith("/api/") or request.url.path == "/":
            response.headers["Cache-Control"] = "no-store"
        return response

    def require_intake(import_id: str) -> Intake:
        if intake is None or intake.id != import_id:
            raise HTTPException(404, tr("Import introuvable ou remplacé."))
        return intake

    def require_analysis(analysis_id: str) -> Inventory:
        if current is None or current.analysis.id != analysis_id:
            raise HTTPException(404, tr("Analyse introuvable ou remplacée."))
        return current

    def get_impact(inventory: Inventory, key: str):
        try:
            return simulate(inventory, key)
        except KeyError:
            raise HTTPException(404, tr("Mod introuvable.")) from None

    @app.get("/api/health")
    async def health():
        return {"version": app.version, "max_file_bytes": MAX_FILE, "max_files": MAX_FILES}

    @app.post("/api/imports", status_code=201)
    async def start_import(request: Request):
        nonlocal intake
        if gate.locked():
            raise HTTPException(409, tr("Un transfert est déjà en cours."))
        async with gate:
            with (await read_limited(request, 4096))[0] as body:
                try:
                    profile = Profile.model_validate_json(body.getvalue())
                except ValidationError:
                    raise HTTPException(422, tr("Le profil d’analyse est invalide.")) from None
            intake = Intake(secrets.token_urlsafe(16), profile)
            return {"id": intake.id}

    @app.put("/api/imports/{import_id}/files")
    async def upload(
        import_id: str, request: Request, name: str = Query(min_length=1, max_length=260),
        omitted_size: int = Query(default=0, ge=0),
    ):
        try:
            label(name, 260)
            if any(char in name for char in ("/", "\\", ":")):
                raise ValueError
        except ValueError:
            raise HTTPException(422, tr("Envoyez uniquement le nom du fichier.")) from None
        if request.headers.get("content-type") != "application/octet-stream":
            raise HTTPException(415, tr("Archive brute attendue."))
        if gate.locked():
            raise HTTPException(409, tr("Un transfert est déjà en cours."))
        async with gate:
            batch = require_intake(import_id)
            if batch.files >= MAX_FILES:
                raise HTTPException(413, tr("Trop de fichiers dans ce lot."))
            try:
                if omitted_size > MAX_FILE:
                    raise HTTPException(413, tr("Archive trop volumineuse."))
                body, size = await read_limited(request, MAX_FILE)
            except HTTPException as exc:
                if exc.status_code != 413:
                    raise
                batch.files += 1
                if len(batch.issues) < MAX_INPUT_ISSUES:
                    batch.issues.append(Issue(code="limit", level="warning", message=tr("Archive au-delà de la limite de 256 Mio."), source=name))
                return {"files": batch.files}
            with body:
                result = await run_in_threadpool(analyze_archive, body, size, name, str(batch.files))
            batch.files += 1
            for mod in result.mods:
                if len(batch.mods) >= MAX_MODS or batch.relations + len(mod.dependencies) > MAX_RELATIONS:
                    result.issues.append(Issue(code="limit", level="warning", message=tr("Capacité de l’inventaire atteinte. Certains mods de cette archive ont été ignorés."), source=name))
                    break
                batch.mods.append(mod)
                batch.relations += len(mod.dependencies)
            batch.issues.extend(result.issues[:MAX_INPUT_ISSUES - len(batch.issues)])
            return {"files": batch.files}

    @app.post("/api/imports/{import_id}/finish")
    async def finish(import_id: str):
        nonlocal intake, current
        if gate.locked():
            raise HTTPException(409, tr("Un transfert est déjà en cours."))
        async with gate:
            batch = require_intake(import_id)
            if not batch.files:
                raise HTTPException(422, tr("Importez au moins un fichier."))
            if len(batch.issues) == MAX_INPUT_ISSUES:
                batch.issues.append(Issue(code="limit", level="warning", message=tr("Liste des signalements d’import plafonnée."), source="Import local"))
            current = await run_in_threadpool(
                build_inventory, batch.id, batch.profile, batch.files, batch.mods, batch.issues,
            )
            intake = None
            return current.analysis

    @app.post("/api/analyses/{analysis_id}/simulate/{key}")
    async def simulate_route(analysis_id: str, key: str):
        return await run_in_threadpool(get_impact, require_analysis(analysis_id), key)

    @app.get("/api/analyses/{analysis_id}/report/{format}")
    async def report(analysis_id: str, format: str, mod: str = Query(default="", max_length=64)):
        if format not in ("json", "md"):
            raise HTTPException(404, tr("Format de rapport inconnu."))
        inventory = require_analysis(analysis_id)
        impact = await run_in_threadpool(get_impact, inventory, mod) if mod else None
        headers = {"Content-Disposition": f'attachment; filename="modscope-rapport.{format}"'}
        if format == "md":
            body = await run_in_threadpool(markdown, inventory.analysis, impact)
            return PlainTextResponse(body, media_type="text/markdown", headers=headers)
        return JSONResponse({
            "schema_version": 1, "analysis": inventory.analysis.model_dump(mode="json"),
            "impact": impact.model_dump(mode="json") if impact else None,
        }, headers=headers)

    if (FRONTEND / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=FRONTEND / "assets"), name="assets")

    @app.get("/")
    async def index():
        if not (FRONTEND / "index.html").is_file():
            return PlainTextResponse(tr("Interface non compilée. Consultez README.fr.md."), status_code=503)
        return FileResponse(FRONTEND / "index.html")

    @app.get("/favicon.svg")
    async def favicon():
        path = FRONTEND / "favicon.svg"
        if not path.is_file():
            raise HTTPException(404)
        return FileResponse(path)

    return app


app = create_app()
