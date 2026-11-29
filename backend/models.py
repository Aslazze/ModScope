from dataclasses import dataclass, field
from typing import Literal

from pydantic import BaseModel, Field

Loader = Literal["Fabric", "Forge"]
Side = Literal["client", "server", "both"]
Kind = Literal["required", "optional", "incompatible"]
Status = Literal[
    "matched", "missing", "optional_missing", "mismatch", "declared", "clear",
    "unverified", "ambiguous", "external", "inactive",
]


class Profile(BaseModel):
    side: Literal["client", "server"] = "client"
    minecraft: str = Field(default="", max_length=128)
    java: str = Field(default="", max_length=128)
    fabricloader: str = Field(default="", max_length=128)
    forge: str = Field(default="", max_length=128)


class Declaration(BaseModel):
    target: str
    kind: Kind
    ranges: list[str]
    side: Side = "both"
    source: str
    rule: str
    conditional: bool = False


class Mod(BaseModel):
    key: str
    id: str
    name: str
    version: str
    loader: Loader
    archive: str
    source: str
    side: Side = "both"
    provides: list[str] = Field(default_factory=list)
    dependencies: list[Declaration] = Field(default_factory=list, exclude=True)


class Issue(BaseModel):
    code: str
    level: Literal["error", "warning", "info"]
    message: str
    source: str
    mods: list[str] = Field(default_factory=list)


@dataclass
class ArchiveResult:
    mods: list[Mod] = field(default_factory=list)
    issues: list[Issue] = field(default_factory=list)


class Relation(Declaration):
    key: str
    owner: str
    provider: str | None = None
    status: Status
    explanation: str


class Analysis(BaseModel):
    id: str
    profile: Profile
    files: int
    mods: list[Mod]
    relations: list[Relation]
    issues: list[Issue]


class Effect(BaseModel):
    mod: str
    cause: str
    path: list[str]
    certain: bool = True


class Impact(BaseModel):
    selected: str
    removed: list[str]
    direct: list[Effect]
    indirect: list[Effect]
    newly_missing: list[str]
    possible_missing: list[str]
    optional: list[str]
    cleared: list[str]
    unaffected: list[str]
