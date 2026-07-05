import psycopg

from app.config import settings


def get_connection() -> psycopg.Connection:
    """Open a new database connection.

    Schema and queries are not implemented yet — this only establishes
    connectivity using DATABASE_URL.
    """
    if not settings.database_url:
        raise RuntimeError("DATABASE_URL is not configured")
    return psycopg.connect(settings.database_url)


def table_exists(conn: psycopg.Connection, table_name: str, schema: str = "public") -> bool:
    """Check whether a table exists. Metadata only — no row access."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT EXISTS (
                SELECT 1 FROM information_schema.tables
                WHERE table_schema = %s AND table_name = %s
            )
            """,
            (schema, table_name),
        )
        (exists,) = cur.fetchone()
        return exists
