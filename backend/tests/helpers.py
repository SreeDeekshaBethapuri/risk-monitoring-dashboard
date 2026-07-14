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


def make_sequenced_mock_connection(fetchone_side_effect=None, fetchall_side_effect=None):
    """Like make_mock_connection, but for services that run several
    distinct queries per call (e.g. patient_detail_service) — each
    `with conn.cursor() as cur:` block gets the same underlying cursor
    mock, so successive fetchone()/fetchall() calls consume the given
    side_effect lists in call order.
    """
    cursor = MagicMock()
    cursor.__enter__.return_value = cursor
    cursor.__exit__.return_value = False
    if fetchone_side_effect is not None:
        cursor.fetchone.side_effect = fetchone_side_effect
    if fetchall_side_effect is not None:
        cursor.fetchall.side_effect = fetchall_side_effect

    conn = MagicMock()
    conn.cursor.return_value = cursor
    conn.close = MagicMock()
    return conn
