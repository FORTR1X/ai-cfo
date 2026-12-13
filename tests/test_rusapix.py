
import os
from dotenv import load_dotenv
from openai import OpenAI

load_dotenv()

api_key = os.getenv("RUSAPIX_API_KEY")
base_url = os.getenv("RUSAPIX_BASE_URL")
model = os.getenv("RUSAPIX_MODEL")

if not all([api_key, base_url, model]):
    raise ValueError("Не найдены настройки Rusapix в .env")

client = OpenAI(
    api_key=api_key,
    base_url=base_url,
)

try:
    response = client.chat.completions.create(
        model=model,
        messages=[
            {
                "role": "user",
                "content": "Ответь одной фразой: AI CFO успешно подключён?"
            }
        ],
        max_tokens=100,
    )

    print("\nОтвет модели:")
    print(response.choices[0].message.content)

    if response.usage:
        print("\nИспользовано токенов:", response.usage.total_tokens)

except Exception as error:
    print("\nОшибка подключения:")
    print(type(error).__name__, str(error))
