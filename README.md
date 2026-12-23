# filesystem-mcp-server

The official [`@modelcontextprotocol/server-filesystem`](https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem)
as a container image, plus **one patch: byte-exact binary writes, and no delete tools**.

Upstream's `write_file` takes text only, so a PDF, an Outlook `.msg` or an image cannot be written
to disk unchanged. Adding a base64 input was declined upstream as out of scope for a reference
server ([#4394](https://github.com/modelcontextprotocol/servers/issues/4394),
[#4401](https://github.com/modelcontextprotocol/servers/pull/4401)); the maintainers suggest building
on the reference servers instead. This repository does that, and leaves out the delete tools upstream added in 2.5.0:
an agent that shares a folder with people should not be able to delete their files.

## What the patch changes

| | Upstream | This image |
|---|---|---|
| `write_file` input | `path`, `content` (text) | `path`, and **either** `content` (text) **or** `content_base64` (the file's exact bytes) |
| Binary write | not possible | decoded strictly (invalid base64 is refused, nothing is written), at most 25 MiB per file |
| HTTP request limit | 4 MiB | 36 MiB, so a 25 MiB file fits as base64 |
| `read_media_file` answer | the file twice, in `content` and `structuredContent` | once, in `content` |
| Reading a whole file over 25 MiB | loaded into memory, which can get the container killed | refused with a clear error (`copy_file`, `move_file` and `head`/`tail` work at any size) |
| Read error while reading a file | can come back as an empty or cut-off file | reported as an error |
| `delete_file`, `delete_directory` | since 2.5.0, after the user confirms | not served |

Everything else is upstream's code, unchanged: path validation, symlink-safe writes, `--read-only`
and `--read-only-dir`, `read_media_file` returning binary files as embedded blob resources.
The patch is [`binary-write.patch`](binary-write.patch) (three files, ~85 lines); the upstream
version is pinned in [`package.json`](package.json) and every dependency by integrity hash in the lockfile.

## Run

```sh
docker run --rm -p 127.0.0.1:3001:3001 --read-only --cap-drop ALL --tmpfs /tmp \
  -v /path/to/folder:/projects/share \
  ghcr.io/veithio/filesystem-mcp-server:<version> /projects/share
```

It serves Streamable HTTP on `:3001/mcp` (`HOST`/`PORT` override; the image sets `HOST=0.0.0.0`,
so put it behind a network boundary: the server has no authentication of its own). Options and
tools are upstream's: see its [README](https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem).
Runs as uid 1000 (`node`), works with a read-only root filesystem and no capabilities.

## Checks

`test/run.sh <image>` starts the image under those restrictions and runs 24 round-trip checks:
binary writes byte-exact (new file, in-place overwrite, wrapped base64, 25 MiB), `read_media_file`
returning the same bytes, text writes unchanged, and refusals (invalid base64, both or neither
field, a path outside the folder, over 25 MiB, any delete). CI runs them on every change.

## Staying current

Renovate opens a pull request for every upstream release and base-image digest. CI builds it
(the build **fails if the patch no longer applies**) and runs the checks; patch and minor updates
merge by themselves when green, majors wait for review. A tag `v<upstream>-<n>` publishes
`ghcr.io/veithio/filesystem-mcp-server:<upstream>-<n>`. Pin it by digest.

## License

The server itself is upstream's work, under the license in [`LICENSE.upstream`](LICENSE.upstream)
(MIT, moving to Apache-2.0). The patch, Dockerfile, tests and CI in this repository are Apache-2.0
([`LICENSE`](LICENSE)). Not affiliated with the Model Context Protocol project.
