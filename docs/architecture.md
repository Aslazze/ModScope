# Architecture and analysis rules

| Component | Responsibility |
| --- | --- |
| `frontend/src` | React with TypeScript, Vite, React Flow, import progress, source inspection, simulation and report controls |
| `backend/archives.py` | Bounded ZIP and metadata reading, Fabric and Forge descriptors, declared nested archives |
| `backend/versions.py` | Fabric predicates and a conservative subset of Maven version-range comparisons |
| `backend/dependencies.py` | Provider index, relationship evaluation, cycle-safe removal simulation |
| `backend/main.py` | FastAPI, local streaming, single in-memory inventory, JSON and Markdown exports |
| `backend/launch.py` | Local application startup and browser handoff |

## Relationship evaluation

Declarations point from the owner to the target ID. IDs are resolved within the same loader and selected environment. Fabric aliases are considered possible providers. Minecraft, Java, Fabric Loader and Forge version values come from the analysis profile. The rules retain descriptor path, field, version expression and explanation. An unknown supplier, unsupported syntax, competing providers or a legacy annotation requirement can make a relationship indeterminate.

Absent means no eligible ID was seen in the analyzed inventory. That inventory can be incomplete when inputs are skipped, dependencies are declared only in Java, or loader behavior depends on additional configuration. Fabric soft conflicts and hard breaks share the incompatibility edge family, and the original field remains visible. Load order, bytecode behavior, loader overrides and cross-loader compatibility layers are outside the analysis.

Reference specifications include [Fabric metadata](https://docs.fabricmc.net/develop/loader/fabric-mod-json), [modern Forge metadata](https://docs.minecraftforge.net/en/latest/gettingstarted/modfiles/), [legacy Forge metadata](https://docs.minecraftforge.net/en/1.12.x/gettingstarted/structuring/) and [Maven version syntax](https://maven.apache.org/pom.html#dependency-version-requirement-specification).

## Simulation

The selected archive supplies the starting set of removed mods. A reverse index tracks owners by eligible providers of each relation. The propagation queue marks an owner unavailable when its required relation loses every candidate provider. The first path through the queue establishes direct or indirect impact, and the queue visits each affected node once per pass, including cycles. A second pass includes uncertain relations. Optional links participate in the report without propagating removal. Incompatibility relief is attributed to the archive actually removed, since transitively affected archives still exist.

## HTTP API

The interface uses the same origin as the API. Requests under `/api/` include `X-Modscope: local`. The API keeps one intake and one completed inventory in memory. Import another batch to replace the inventory.

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | App version and import limits |
| `POST /api/imports` | Start an intake with a JSON analysis profile |
| `PUT /api/imports/{id}/files?name=example.jar` | Read raw bytes as `application/octet-stream` |
| `POST /api/imports/{id}/finish` | Resolve graph and return analysis |
| `POST /api/analyses/{id}/simulate/{key}` | Compute virtual removal from a node key |
| `GET /api/analyses/{id}/report/{json or md}?mod={key}` | Export the analysis with an optional simulation |
