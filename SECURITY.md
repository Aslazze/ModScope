# Security

MODSCOPE 0.1 is a single-machine tool. Run the supplied launcher to bind it to loopback with proxy headers disabled. Keep it off public or shared networks. It accepts local, same-origin browser requests and checks the HTTP Host.

JARs are streamed one at a time into bounded memory. Only recognized metadata entries and explicitly declared embedded archives are opened. MODSCOPE never extracts ZIP paths, reads Java classes, starts a Java process, edits the selected mod folder, or sends files to external services.

The default limits are 800 input archives, 256 MiB per outer archive, 8 MiB and 32,000 entries per ZIP central directory, 1 MiB per metadata entry, 96 embedded JARs, 48 MiB of expanded embedded archives and three nesting levels per input. A scan retains at most 1,800 mods and 16,000 relation declarations overall. Malformed, unsupported and skipped files appear in diagnostics. Analysis and reports contain archive basenames and internal paths supplied by the selected files.

Report suspected vulnerabilities privately to the project maintainer through your distribution channel. Include the MODSCOPE version, the affected behavior and a synthetic reproducer if available. Remove private paths, modpack names and personal files.
