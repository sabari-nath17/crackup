# Crackup MCP tools

Start the server for one project: `node mcp/cli.mjs <project.crackup | handover.zip>` (stdio, Node 26). Create the token once with `node mcp/cli.mjs token <project>`; it is stored next to the project as `<project>.token`. Every tool call needs it: the `token` argument, or `CRACKUP_TOKEN` in the server's environment. A wrong or missing token returns `isError` with "Unauthorized" and no project data.

Reads are served from the compiler, so `annotations`, `references`, rules and `preserve` have exactly the shapes in [intent-schema.md](intent-schema.md). Each read also returns `ready`, `errors` and `warnings` (issue codes, no internal ids).

| Tool | Arguments | Returns |
|---|---|---|
| `list_projects` | none | The one project this server serves |
| `get_project_context` | none | Name, counts, screens, task, readiness and issues |
| `list_screens` | none | Screens with route, platform, viewport, breakpoint, `annotationCount` |
| `get_screen` | `screenCode` | Metadata plus the image. Refused (`Redaction is required`) while a redaction mask may cover the screen; no pixels are then returned |
| `get_annotations` | `screenCode?`, `status?`, `action?` | `annotations` (compiled changes) and `preserve` regions |
| `get_references` | `referenceCode?` | References with `adopt` links and sentences. The image only with `referenceCode`, and never when cropped or when redactions exist |
| `get_component_spec` | `componentCode?` | `{ components }`: the compiled component specifications (props changed from upstream, states, motion, instances), one component by code or all |
| `get_design_rules` | `category?` | Approved `rules` and `avoid` |
| `get_protected_regions` | `screenCode?` | `protected`: the Preserve regions |
| `get_pending_changes` | `screenCode?` | `pending`: open and reopened annotations, with the `preserve` regions that travel with them |
| `report_implementation` | `report` | Stages `{ "ANN-001": { status, note? } }` to `<project>.reports.json`. Unknown codes are refused |
| `submit_review_artifact` | `screenCode`, `image`, `note?` | Stages a base64 PNG, JPEG or WebP (6 MB) for Implementation Review |

The server never writes the project file. `report_implementation` and `submit_review_artifact` only add to `<project>.reports.json`, which the designer imports in Crackup (Sketch menu, Import agent report). A staged report changes nothing until they do.
