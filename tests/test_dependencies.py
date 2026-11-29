from io import BytesIO

from backend.archives import analyze_archive
from backend.dependencies import build_inventory, simulate
from backend.models import Profile

from .fixtures import demo_pack, fabric_jar


def inventory(files, profile=None):
    mods, issues = [], []
    for index, (name, data) in enumerate(files.items()):
        result = analyze_archive(BytesIO(data), len(data), name, str(index))
        mods.extend(result.mods)
        issues.extend(result.issues)
    return build_inventory("test", profile or Profile(), len(files), mods, issues)


def test_direct_indirect_optional_cleared_and_unaffected():
    pack = inventory(demo_pack())
    keys = {mod.id: mod.key for mod in pack.analysis.mods}
    result = simulate(pack, keys["orbit_core"])
    assert result.removed == [keys["orbit_core"]]
    assert [effect.mod for effect in result.direct] == [keys["atlas_world"]]
    assert [effect.mod for effect in result.indirect] == [keys["trail_maps"]]
    assert result.indirect[0].path == [keys["orbit_core"], keys["atlas_world"], keys["trail_maps"]]
    assert len(result.newly_missing) == 2
    assert not result.possible_missing
    assert len(result.optional) == 1
    assert len(result.cleared) == 1
    assert keys["quiet_clouds"] in result.unaffected
    assert keys["lantern"] not in result.unaffected
    assert any(item.target == "shade_api" and item.status == "missing" for item in pack.analysis.relations)
    assert not set(result.newly_missing) & {item.key for item in pack.analysis.relations if item.status == "missing"}


def test_cycle_propagates_once_and_terminates():
    pack = inventory({
        "base.jar": fabric_jar("base"),
        "alpha.jar": fabric_jar("alpha", depends={"base": "*", "beta": "*"}),
        "beta.jar": fabric_jar("beta", depends={"alpha": "*"}),
    })
    result = simulate(pack, "0:0")
    assert [effect.path for effect in result.direct + result.indirect] == [["0:0", "1:0"], ["0:0", "1:0", "2:0"]]
    assert len(result.newly_missing) == 3
    assert not result.unaffected


def test_removing_containing_archive_retires_embedded_mod_and_alias():
    pack = inventory({
        "host.jar": fabric_jar("host", jars=[{"file": "embedded.jar"}], _nested={
            "embedded.jar": fabric_jar("embedded", provides=["api_alias"]),
        }),
        "addon.jar": fabric_jar("addon", depends={"api_alias": "*"}),
    })
    result = simulate(pack, "0:1")
    assert result.removed == ["0:0", "0:1"]
    assert result.direct[0].path == ["0:1", "1:0"]


def test_alternate_provider_suppresses_inferred_loss():
    pack = inventory({
        "first.jar": fabric_jar("duplicate", "1.0"),
        "second.jar": fabric_jar("duplicate", "2.0"),
        "addon.jar": fabric_jar("addon", depends={"duplicate": "*"}),
        "locked.jar": fabric_jar("locked", depends={"duplicate": ">=2"}),
    })
    assert any(issue.code == "duplicate_id" for issue in pack.analysis.issues)
    assert pack.analysis.relations[0].status == "ambiguous"
    assert not simulate(pack, "0:0").direct
    after = simulate(pack, "1:0")
    assert after.direct[0].mod == "3:0"
    assert not after.direct[0].certain
    assert after.possible_missing and not after.newly_missing


def test_incomplete_versions_cannot_assert_conflict_or_certain_impact():
    pack = inventory({
        "lib.jar": fabric_jar("lib", "26w17a"),
        "addon.jar": fabric_jar("addon", depends={"lib": ">=2"}, breaks={"lib": ">=2"}),
        "more.jar": fabric_jar("more", depends={"addon": "*"}),
    })
    assert [item.status for item in pack.analysis.relations] == ["unverified", "unverified", "matched"]
    assert not any(issue.code == "declared" for issue in pack.analysis.issues)
    result = simulate(pack, "0:0")
    assert len(result.possible_missing) == 2 and not result.newly_missing
    assert all(not effect.certain for effect in result.direct + result.indirect)


def test_versions_runtime_and_environment():
    pack = inventory(demo_pack(), Profile(side="server", minecraft="1.21.1"))
    relations = {item.target: item for item in pack.analysis.relations}
    assert relations["minecraft"].status == "matched"
    assert relations["client_tools"].status == "inactive"
    assert relations["forge_extra"].status == "optional_missing"
    assert relations["forge_core"].status == "matched"
    pack = inventory(demo_pack(), Profile(minecraft="1.22"))
    relations = {item.target: item for item in pack.analysis.relations}
    assert relations["minecraft"].status == "mismatch"
    assert relations["client_tools"].status == "missing"


def test_incompatible_version_is_not_a_newly_missing_relation():
    pack = inventory({
        "lib.jar": fabric_jar("lib", "1"),
        "addon.jar": fabric_jar("addon", depends={"lib": ">=2"}),
    })
    assert pack.analysis.relations[0].status == "mismatch"
    assert simulate(pack, "0:0").newly_missing == []
