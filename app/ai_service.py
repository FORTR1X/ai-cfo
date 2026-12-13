
import os

from dotenv import load_dotenv
from openai import OpenAI

load_dotenv()


def get_ai_client() -> OpenAI:
    """Создаёт клиент для подключения к Rusapix."""

    api_key = os.getenv("RUSAPIX_API_KEY")
    base_url = os.getenv("RUSAPIX_BASE_URL")
    
    if not api_key or not base_url:
        raise RuntimeError(
            "Не настроены RUSAPIX_API_KEY или RUSAPIX_BASE_URL в .env"
        )

    return OpenAI(
        api_key=api_key,
        base_url=base_url,
        timeout=45.0,
        max_retries=1,
    )


def ask_ai(question: str, system_prompt: str | None = None) -> str:
    """Отправляет запрос AI-модели и возвращает текст ответа."""

    model = os.getenv("RUSAPIX_MODEL")

    if not model:
        raise RuntimeError("Не задана переменная RUSAPIX_MODEL в .env")

    messages = []

    if system_prompt:
        messages.append({
            "role": "system",
            "content": system_prompt,
        })

    messages.append({
        "role": "user",
        "content": question,
    })

    client = get_ai_client()

    response = client.chat.completions.create(
        model=model,
        messages=messages,
        max_tokens=1000,
    )

    answer = response.choices[0].message.content

    if not answer:
        raise RuntimeError("AI-модель вернула пустой ответ")

    return answer.strip()
