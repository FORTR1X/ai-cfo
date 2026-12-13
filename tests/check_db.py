from app.database import get_connection


try:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT version();")
            version = cur.fetchone()[0]

            print("УСПЕХ: подключение к Supabase установлено!")
            print("PostgreSQL:", version.split(",")[0])

except Exception as e:
    print("ОШИБКА:", type(e).__name__)
    print(str(e).splitlines()[0])