import pytest

from backend.versions import matches


@pytest.mark.parametrize(("version", "ranges", "verdict"), [
    ("1.21.4", ["~1.21.1"], True),
    ("1.22", ["~1.21.1"], False),
    ("2.4.1+metadata", [">=2 <3"], True),
    ("2.0.0-beta.2", [">=2.0.0-beta.1 <2.0"], True),
    ("1.8-beta.2", ["1.x"], True),
    ("0.9", ["^0.2"], True),
    ("1.5", ["2.x", ">=1 <2"], True),
    ("1.5", ["3.x", ">=7.0"], False),
    ("1.0", ["invalid || expression"], None),
    ("26w17a", ["26w17a"], True),
    ("26w17a", [">=1.0"], None),
    ("${file.jarVersion}", ["<5"], None),
])
def test_fabric_version_rules(version, ranges, verdict):
    assert matches("Fabric", version, ranges) is verdict


@pytest.mark.parametrize(("version", "range_text", "verdict"), [
    ("47.1.0", "[47,48)", True),
    ("48", "[47,48)", False),
    ("2.0.0", "[2]", True),
    ("1.1", "(,1.0],[1.2,)", False),
    ("1.2", "(,1.0],[1.2,)", True),
    ("17", "[17,)", True),
    ("2.0", "[3,1]", None),
    ("2.0", "[1,3],", None),
    ("3.0-rc1", "[3,)", None),
    ("3.0", "[3.0-rc1,)", None),
    ("3.0", "3.0", None),
    ("3.0", "", True),
])
def test_forge_version_rules(version, range_text, verdict):
    assert matches("Forge", version, [range_text]) is verdict
