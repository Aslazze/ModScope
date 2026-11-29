# MODSCOPE 0.1

MODSCOPE is an open-source dependency and removal-impact explorer for Minecraft Java Edition modpacks. It reads local Fabric and Forge JAR metadata, builds an interactive dependency graph, and estimates what a virtual removal would affect.

[Download the latest release](https://github.com/Aslazze/ModScope/releases/latest)

![MODSCOPE demo showing an archive selection, direct and indirect removal effects, and the affected mods highlighted in the graph](docs/demo.gif)

The demo uses a sample modpack with generated JARs.

[Lire la documentation en français](README.fr.md)

## Start locally

On Windows x64, extract the portable ZIP from the latest release and double-click `Start MODSCOPE.cmd`. The package includes Python and the built interface and runs offline.

### Run from source

Install Python 3.11 or later with `venv`, Node.js 22 or later with npm, and a browser with directory selection support, such as Edge, Chrome, or Firefox. Run the command matching your system from this directory.

| System | Command |
| --- | --- |
| Windows | Double-click `demarrer-windows.bat` or run `.\demarrer-windows.bat` |
| Linux | `bash ./demarrer-linux.sh` |

The scripts install dependencies and build the interface on first launch. This preparation uses the package registries unless you already have the packages cached. Later launches run offline. If the default Python is older, set `MODSCOPE_PYTHON` to the full path of a compatible executable before running the script. Pass `--setup` to reinstall dependencies and rebuild.

Open [MODSCOPE on localhost](http://127.0.0.1:8765) if the browser does not open. Stop the server with `Ctrl+C` in its terminal.

## Explore a modpack

The interface uses the browser language, which usually follows the system language. English, French, Spanish, German, Portuguese, Italian, Russian, Simplified Chinese, Japanese and Arabic are available. Other languages fall back to English.

1. On the dashboard, choose a local folder or select several JARs. Folder selection includes JARs in subfolders. The default profile is the Minecraft client. Before importing, you can select dedicated server or enter runtime versions.
2. Inspect the mod list, diagnostics, or dependency graph. An arrow points from the mod declaring the relation to its target. Expand a relation or diagnostic to read its source.
3. Select a mod and choose **Simuler la suppression**. The simulation removes the complete containing archive from its model, including other mods or embedded mods in that JAR. It lists direct and indirect effects, potential effects, optional relations, and mods with no identified impact.
4. From **Rapport**, export JSON or Markdown, optionally with your latest simulation.

## Scope of analysis

- Fabric schema 1, Forge `META-INF/mods.toml`, and the readable parts of legacy `mcmod.info`. MODSCOPE reads declared embedded JARs within its limits. Loader selection among competing providers remains uncertain.
- Fabric `depends`, `recommends`, `suggests`, `breaks` and `conflicts` are distinguished in the sources. Modern Forge metadata declares mandatory and optional dependencies, versions and environment. Legacy relations are conditional on Java annotations.
- Unrecognized version syntax and external runtime versions left blank appear as **Non vérifié**. Forge Maven intervals with numeric versions are supported. Qualified Maven versions and bare Maven recommendations may remain unverified.
- A declared incompatibility applies when the matching rule and version appear in the imported metadata. Loading behavior, runtime conflicts and Java annotations are outside this static analysis.
- The server binds to loopback. JAR contents stay in memory during scanning. MODSCOPE does not run Java, extract archives, modify the Minecraft folder, or send mod files off the machine. Closing the server clears the analysis.

## Development and tests

See [CONTRIBUTING.md](CONTRIBUTING.md), [architecture](docs/architecture.md) and [SECURITY.md](SECURITY.md). Backend tests generate their own JAR fixtures. The project is licensed under [MIT](LICENSE).
