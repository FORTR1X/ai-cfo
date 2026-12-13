
import os

from app.ai_service import get_ai_client


MODEL = "deepseek/deepseek-v4.1-flash-1017"

financial_data = """
{
    "month": "2026-12-01",
    "total_income": "3000",
    "total_expenses": "510",
    "balance": "2490",
    "expenses_by_category": [
        {"category": "food", "amount": "500"},
        {"category": "test", "amount": "10"}
    ],
    "budgets": [
        {
            "category": "food",
            "limit": "600",
            "spent": "500",
            "remaining": "100",
            "exceeded": false
        }
    ]
}
"""

system_prompt = (
    "Ты — AI CFO, персональный финансовый помощник. "
    "Отвечай на русском языке. Анализируй только предоставленные данные. "
    "Не выдумывай факты и суммы. "
    "Не называй разницу доходов и расходов накоплениями. "
    "Не утверждай, что бюджет будет превышен без подтверждённого прогноза. "
    "Не предлагай удалять операции. "
    "Дай краткий анализ и три практические рекомендации."
    "Не называй разницу доходов и расходов свободным остатком. "
)

client = get_ai_client()

response = client.chat.completions.create(
    model=MODEL,
    messages=[
        {"role": "system", "content": system_prompt},
        {
            "role": "user",
            "content": (
                "Проанализируй мои финансы за декабрь 2026. "
                "Дай три рекомендации по экономии.\n\n"
                f"Финансовые данные:\n{financial_data}"
            ),
        },
    ],
    max_tokens=1200,
)

answer = response.choices[0].message.content

print("\n--- ОТВЕТ DEEPSEEK ---\n")
print(answer or "Модель вернула пустой ответ")

if response.usage:
    prompt_tokens = response.usage.prompt_tokens
    completion_tokens = response.usage.completion_tokens

    input_cost = prompt_tokens * 4.86 / 1_000_000
    output_cost = completion_tokens * 14.58 / 1_000_000

    print("\n--- РАСХОД ---")
    print(f"Входящие токены: {prompt_tokens}")
    print(f"Исходящие токены: {completion_tokens}")
    print(f"Всего токенов: {prompt_tokens + completion_tokens}")
    print(f"Расчётная стоимость: {input_cost + output_cost:.6f} ₽")
