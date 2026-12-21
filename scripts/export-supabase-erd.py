"""Export the live Supabase public REST schema as a DBML diagram."""

import json
import re
import time
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
ENV_FILE = ROOT / "backend" / ".env"
OUTPUT = ROOT / "docs" / "supabase-full-erd.dbml"


def load_env(path: Path) -> dict[str, str]:
    values = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, value = line.split("=", 1)
            values[key] = value.strip().strip('"')
    return values


def dbml_type(prop: dict) -> str:
    kind = prop.get("type")
    fmt = prop.get("format")
    if fmt == "jsonb":
        return "jsonb"
    if fmt == "tsvector":
        return "tsvector"
    if fmt == "timestamp with time zone":
        return "timestamptz"
    if fmt == "character varying":
        return "varchar"
    if fmt == "smallint":
        return "smallint"
    if fmt == "bigint":
        return "bigint"
    if fmt == "double precision":
        return "double"
    if kind == "integer":
        return "bigint" if fmt == "int64" else "integer"
    if kind == "number":
        return "double" if fmt in {"float", "double"} else "numeric"
    if kind == "boolean":
        return "boolean"
    if kind in {"object", "array"}:
        return "jsonb"
    if fmt == "uuid":
        return "uuid"
    if fmt == "date-time":
        return "timestamptz"
    if fmt == "date":
        return "date"
    return "text"


def main() -> None:
    env = load_env(ENV_FILE)
    secret = env["SUPABASE_SECRET_KEY"]
    request = urllib.request.Request(
        env["SUPABASE_URL"].rstrip("/") + "/rest/v1/",
        headers={
            "apikey": secret,
            "Authorization": "Bearer " + secret,
            "Accept": "application/openapi+json",
        },
    )
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                definitions = json.load(response)["definitions"]
            break
        except (OSError, TimeoutError):
            if attempt == 2:
                raise
            time.sleep(attempt + 1)

    lines = [
        "// Exported from the live Supabase public schema via PostgREST OpenAPI.",
        "// Only declared database foreign keys are drawn as relationships.",
        "// Supabase Auth tables in the auth schema are outside this diagram.",
        "",
    ]
    refs = []
    column_count = 0
    for table in sorted(definitions):
        properties = definitions[table].get("properties", {})
        primary_keys = []
        lines.append(f"Table {table} {{")
        for column, prop in properties.items():
            description = prop.get("description", "")
            if "<pk/>" in description:
                primary_keys.append(column)
            fk = re.search(r"<fk table='([^']+)' column='([^']+)'/>", description)
            if fk:
                refs.append((table, column, fk.group(1), fk.group(2)))
            lines.append(f"  {column} {dbml_type(prop)}")
            column_count += 1
        if primary_keys:
            lines.extend(["", "  indexes {"])
            key = primary_keys[0] if len(primary_keys) == 1 else "(" + ", ".join(primary_keys) + ")"
            lines.append(f"    {key} [pk]")
            lines.append("  }")
        lines.extend(["}", ""])

    lines.append("// Declared foreign keys")
    for source_table, source_column, target_table, target_column in sorted(refs):
        lines.append(
            f"Ref: {source_table}.{source_column} > {target_table}.{target_column}"
        )
    lines.append("")
    OUTPUT.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {OUTPUT.relative_to(ROOT)}: {len(definitions)} tables, {column_count} columns, {len(refs)} foreign keys")


if __name__ == "__main__":
    main()
