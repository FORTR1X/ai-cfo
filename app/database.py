
import json
import os
from contextlib import contextmanager
from pathlib import Path

import psycopg
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


@contextmanager
def get_connection(current_user: dict):
    database_url = os.getenv("DATABASE_URL")

    if not database_url:
        raise RuntimeError("DATABASE_URL не найден в .env")

    claims = {
        "sub": current_user["sub"],
        "role": "authenticated",
        "email": current_user.get("email"),
    }

    with psycopg.connect(database_url, connect_timeout=10) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT set_config('request.jwt.claims', %s, true)",
                (json.dumps(claims),),
            )
            cur.execute("SET LOCAL ROLE authenticated")

        yield conn
