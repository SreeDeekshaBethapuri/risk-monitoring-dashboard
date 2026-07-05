from unittest.mock import MagicMock


def make_mock_connection(fetchall_return=(), fetchone_return=None):
    """Build a MagicMock standing in for a psycopg connection, supporting
    the `with conn.cursor() as cur:` pattern used throughout the services.
    """
    cursor = MagicMock()
    cursor.__enter__.return_value = cursor
    cursor.__exit__.return_value = False
    cursor.fetchall.return_value = fetchall_return
    cursor.fetchone.return_value = fetchone_return

    conn = MagicMock()
    conn.cursor.return_value = cursor
    conn.close = MagicMock()
    return conn
