"""Privacy-safe schema inspector.

Prints structure only: schema names, table names, column names, column
data types, primary keys, and foreign keys. Row counts are printed only
when --counts is passed. No row contents (patient names, patient ids,
timestamps, metric values, symptom values, or any other cell data) are
ever queried or printed.

Usage (from backend/):
    python -m scripts.inspect_schema_safe
    python -m scripts.inspect_schema_safe --counts
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from psycopg import sql  # noqa: E402

from app.db import get_connection  # noqa: E402

EXCLUDED_SCHEMAS = ("pg_catalog", "information_schema")


def get_tables(conn) -> list[tuple[str, str]]:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT table_schema, table_name
            FROM information_schema.tables
            WHERE table_schema NOT IN %s
            ORDER BY table_schema, table_name
            """,
            (EXCLUDED_SCHEMAS,),
        )
        return cur.fetchall()


def get_columns(conn) -> list[tuple[str, str, str, str, str]]:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT table_schema, table_name, column_name, data_type, is_nullable
            FROM information_schema.columns
            WHERE table_schema NOT IN %s
            ORDER BY table_schema, table_name, ordinal_position
            """,
            (EXCLUDED_SCHEMAS,),
        )
        return cur.fetchall()


def get_primary_keys(conn) -> list[tuple[str, str, str]]:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT tc.table_schema, tc.table_name, kcu.column_name
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
              ON tc.constraint_name = kcu.constraint_name
             AND tc.table_schema = kcu.table_schema
            WHERE tc.constraint_type = 'PRIMARY KEY'
              AND tc.table_schema NOT IN %s
            ORDER BY tc.table_schema, tc.table_name, kcu.ordinal_position
            """,
            (EXCLUDED_SCHEMAS,),
        )
        return cur.fetchall()


def get_foreign_keys(conn) -> list[tuple[str, str, str, str, str, str]]:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT
                tc.table_schema, tc.table_name, kcu.column_name,
                ccu.table_schema AS foreign_table_schema,
                ccu.table_name AS foreign_table_name,
                ccu.column_name AS foreign_column_name
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
              ON tc.constraint_name = kcu.constraint_name
             AND tc.table_schema = kcu.table_schema
            JOIN information_schema.constraint_column_usage ccu
              ON tc.constraint_name = ccu.constraint_name
             AND tc.table_schema = ccu.table_schema
            WHERE tc.constraint_type = 'FOREIGN KEY'
              AND tc.table_schema NOT IN %s
            ORDER BY tc.table_schema, tc.table_name
            """,
            (EXCLUDED_SCHEMAS,),
        )
        return cur.fetchall()


def get_row_count(conn, table_schema: str, table_name: str) -> int:
    query = sql.SQL("SELECT count(*) FROM {}.{}").format(
        sql.Identifier(table_schema), sql.Identifier(table_name)
    )
    with conn.cursor() as cur:
        cur.execute(query)
        (count,) = cur.fetchone()
        return count


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--counts",
        action="store_true",
        help="Also print row counts per table (counts only, never row contents).",
    )
    args = parser.parse_args()

    conn = get_connection()
    try:
        tables = get_tables(conn)
        columns = get_columns(conn)
        primary_keys = get_primary_keys(conn)
        foreign_keys = get_foreign_keys(conn)

        columns_by_table: dict[tuple[str, str], list[tuple[str, str, str]]] = {}
        for schema, table, column, data_type, is_nullable in columns:
            columns_by_table.setdefault((schema, table), []).append(
                (column, data_type, is_nullable)
            )

        pks_by_table: dict[tuple[str, str], list[str]] = {}
        for schema, table, column in primary_keys:
            pks_by_table.setdefault((schema, table), []).append(column)

        fks_by_table: dict[tuple[str, str], list[tuple[str, str, str, str]]] = {}
        for schema, table, column, f_schema, f_table, f_column in foreign_keys:
            fks_by_table.setdefault((schema, table), []).append(
                (column, f_schema, f_table, f_column)
            )

        print("=== Schema Inspection (structure only, no row contents) ===\n")

        for schema, table in tables:
            print(f"[{schema}.{table}]")

            for column, data_type, is_nullable in columns_by_table.get((schema, table), []):
                nullable = "NULL" if is_nullable == "YES" else "NOT NULL"
                print(f"  - {column}: {data_type} {nullable}")

            pk_columns = pks_by_table.get((schema, table))
            if pk_columns:
                print(f"  PRIMARY KEY: ({', '.join(pk_columns)})")

            for column, f_schema, f_table, f_column in fks_by_table.get((schema, table), []):
                print(f"  FOREIGN KEY: {column} -> {f_schema}.{f_table}.{f_column}")

            if args.counts:
                row_count = get_row_count(conn, schema, table)
                print(f"  ROW COUNT: {row_count}")

            print()
    finally:
        conn.close()


if __name__ == "__main__":
    main()
