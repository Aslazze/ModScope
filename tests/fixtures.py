import json
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile


def jar(entries):
    data = BytesIO()
    with ZipFile(data, "w", ZIP_DEFLATED) as archive:
        for name, content in entries.items():
            archive.writestr(name, content)
    return data.getvalue()


def fabric_jar(identifier, version="1.0.0", **metadata):
    document = {"schemaVersion": 1, "id": identifier, "version": version, **metadata}
    nested = document.pop("_nested", {})
    return jar({"fabric.mod.json": json.dumps(document), **nested})


FORGE_TOML = """
modLoader = "javafml"
loaderVersion = "[47,)"
license = "MIT"

[[mods]]
modId = "forge_tools"
displayName = "Forge Tools"
version = "${file.jarVersion}"

[[mods]]
modId = "forge_core"
displayName = "Forge Core"
version = "2.1.0"

[[dependencies.forge_tools]]
modId = "forge_core"
mandatory = true
versionRange = "[2.0,3)"
side = "BOTH"

[[dependencies.forge_tools]]
modId = "client_tools"
mandatory = true
versionRange = ""
side = "CLIENT"

[[dependencies.forge_tools]]
modId = "forge_extra"
mandatory = false
versionRange = "[1.0,)"
side = "BOTH"
"""


def forge_jar():
    return jar({
        "META-INF/mods.toml": FORGE_TOML,
        "META-INF/MANIFEST.MF": "Manifest-Version: 1.0\r\nImplementation-Version: 2.\r\n 4.0\r\n\r\n",
    })


def demo_pack():
    return {
        "orbit-core.jar": fabric_jar("orbit_core", "2.4.1", name="Orbit Core", provides=["orbit_api"], depends={"minecraft": "~1.21.1"}),
        "atlas-world.jar": fabric_jar("atlas_world", "1.8.0", name="Atlas World", depends={"orbit_api": ">=2.0 <3"}),
        "trail-maps.jar": fabric_jar("trail_maps", "0.9.5", name="Trail Maps", depends={"atlas_world": "*"}),
        "lantern.jar": fabric_jar("lantern", "3.1.0", name="Lantern", suggests={"orbit_core": "*"}),
        "silver-ui.jar": fabric_jar("silver_ui", "4.0.2", name="Silver UI", depends={"shade_api": "*"}, conflicts={"orbit_core": "<3"}),
        "quiet-clouds.jar": fabric_jar("quiet_clouds", "1.0.0", name="Quiet Clouds"),
        "forge-tools.jar": forge_jar(),
    }
