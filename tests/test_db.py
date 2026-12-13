
import os
import psycopg
from dotenv import load_dotenv
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    print("ОШИБКА: DATABASE_URL не найден")
else:
    try:
        with psycopg.connect(DATABASE_URL, connect_timeout=10) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT version();")
                print("УСПЕХ: подключение к Supabase установлено!")
                print("PostgreSQL:", cur.fetchone()[0].split(",")[0])
    except Exception as e:
        print("ОШИБКА:", type(e).__name__)
        print(str(e).splitlines()[0])
