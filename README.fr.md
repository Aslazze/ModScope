# MODSCOPE 0.1

MODSCOPE analyse les dépendances des modpacks Fabric et Forge de Minecraft Java Edition. Il construit un graphe interactif et estime les effets de la suppression virtuelle d’un mod.

[Read the English documentation](README.md)

[Download the latest release](https://github.com/Aslazze/ModScope/releases/latest)

## Démarrer

Installez Python 3.11 ou plus récent avec `venv`, Node.js 22 ou plus récent avec npm, et un navigateur compatible avec la sélection de dossiers, par exemple Edge, Chrome ou Firefox.

| Système | Commande depuis le dossier du projet |
| --- | --- |
| Windows | Double-cliquez sur `demarrer-windows.bat` ou lancez `.\demarrer-windows.bat` |
| Linux | `bash ./demarrer-linux.sh` |

Le premier lancement installe les dépendances et compile l’interface. Cette préparation utilise les dépôts de paquets si les dépendances sont absentes du cache. Les lancements suivants fonctionnent hors ligne. Si le Python par défaut est trop ancien, renseignez `MODSCOPE_PYTHON` avec le chemin complet d’un exécutable compatible. L’option `--setup` relance l’installation et la compilation.

Si le navigateur ne s’ouvre pas automatiquement, accédez à [MODSCOPE sur localhost](http://127.0.0.1:8765). Pour fermer le serveur, utilisez `Ctrl+C` dans son terminal.

## Utiliser MODSCOPE

L’interface suit la langue déclarée par le navigateur, généralement celle du système. Les langues disponibles sont l’anglais, le français, l’espagnol, l’allemand, le portugais, l’italien, le russe, le chinois simplifié, le japonais et l’arabe. Pour une autre langue, l’application utilise l’anglais.

1. Dans **Tableau de bord**, choisissez le dossier de mods ou sélectionnez plusieurs fichiers JAR. La sélection d’un dossier inclut ses sous-dossiers. Le profil Client s’applique par défaut. Avant l’import, vous pouvez choisir Serveur dédié et renseigner les versions des composants externes.
2. Consultez les signalements, filtrez l’inventaire ou ouvrez **Graphe**. La flèche va du mod déclarant vers l’identifiant ciblé. Dépliez une relation pour lire sa règle, sa plage de versions et sa source.
3. Sélectionnez un mod et cliquez sur **Simuler la suppression**. La simulation retire virtuellement son JAR entier, y compris les éventuels autres mods de la même archive. Consultez les dépendants directs et indirects, les pertes possibles, les relations facultatives et les mods pour lesquels aucun effet n’a été identifié.
4. Dans **Rapport**, téléchargez le JSON ou le Markdown. La dernière simulation peut être incluse dans les deux formats.

## Périmètre

- MODSCOPE lit `fabric.mod.json` de schéma 1, `META-INF/mods.toml`, ainsi que les champs exploitables de `mcmod.info`. Il inspecte aussi les JAR embarqués déclarés, dans les limites documentées.
- Il conserve les catégories Fabric `depends`, `recommends`, `suggests`, `breaks` et `conflicts` dans les sources. Il lit les dépendances Forge obligatoires et facultatives, les versions et le côté d’exécution. Pour Forge historique, les relations restent conditionnelles à une annotation Java.
- Les plages indéterminées et les versions externes absentes du profil sont affichées comme **Non vérifié**. Les intervalles Maven numériques sont pris en charge. Les versions Maven qualifiées et les recommandations Maven simples peuvent rester indéterminées.
- Une incompatibilité applicable relève d’une déclaration qui correspond aux versions importées. L’analyse statique couvre les métadonnées disponibles et laisse le comportement en jeu à vérifier.
- L’application communique via la boucle locale. Elle analyse les JAR en mémoire, sans extraction, exécution, modification ni envoi externe. L’inventaire est effacé à l’arrêt du serveur.

Pour contribuer ou lancer les tests, consultez [CONTRIBUTING.md](CONTRIBUTING.md), [l’architecture](docs/architecture.md) et [les règles de sécurité](SECURITY.md). Le projet est sous [licence MIT](LICENSE).
