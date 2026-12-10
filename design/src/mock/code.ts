export const PYTHON_SAMPLE = `"""Order processing service."""
from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from decimal import Decimal

logger = logging.getLogger(__name__)

MAX_RETRIES = 3
TAX_RATE = Decimal("0.0825")


@dataclass(slots=True)
class Order:
    id: int
    customer: str
    items: list[tuple[str, int, Decimal]] = field(default_factory=list)

    @property
    def total(self) -> Decimal:
        subtotal = sum(price * qty for _, qty, price in self.items)
        return subtotal * (1 + TAX_RATE)


class OrderService:
    def __init__(self, repo: "Repository") -> None:
        self._repo = repo

    async def process(self, order: Order, *, dry_run: bool = False) -> bool:
        # Retry transient storage errors with exponential backoff
        for attempt in range(1, MAX_RETRIES + 1):
            try:
                if not dry_run:
                    await self._repo.save(order)
                logger.info("Saved order %d for %s\\n", order.id, order.customer)
                return True
            except ConnectionError as exc:
                delay = 0.5 * 2 ** attempt
                logger.warning(f"Attempt {attempt} failed: {exc!r}, retry in {delay:.1f}s")
                await asyncio.sleep(delay)
        return False


if __name__ == "__main__":
    asyncio.run(OrderService(None).process(Order(1, "Anna")))
`;

export const MODELS_SAMPLE = `from dataclasses import dataclass
from decimal import Decimal
from enum import StrEnum


class OrderStatus(StrEnum):
    NEW = "new"
    PAID = "paid"
    SHIPPED = "shipped"


@dataclass(frozen=True)
class Customer:
    id: int
    name: str
    email: str | None = None

    def display_name(self) -> str:
        return self.name or f"customer-{self.id}"


def apply_discount(total: Decimal, percent: int = 10) -> Decimal:
    if not 0 <= percent <= 100:
        raise ValueError("percent must be between 0 and 100")
    return total * (100 - percent) / 100
`;

export const ROUTES_SAMPLE = `import { Router } from 'express';
import type { Request, Response } from 'express';
import { OrderService } from './service';

interface CreateOrderBody {
  customerId: number;
  items: { sku: string; qty: number }[];
}

const router = Router();
const service = new OrderService();

router.post('/orders', async (req: Request<{}, {}, CreateOrderBody>, res: Response) => {
  const { customerId, items } = req.body;
  if (items.length === 0) {
    return res.status(400).json({ error: 'Order has no items' });
  }
  const order = await service.create(customerId, items);
  res.status(201).json(order);
});

export default router;
`;

export const README_SAMPLE = `# orders-service

Order processing API with retry-safe storage.

## Getting started

\`\`\`bash
python -m venv .venv
pip install -e .
pytest
\`\`\`

- **Retries:** transient storage errors back off exponentially
- **Config:** see \`pyproject.toml\`
`;

export const CSHARP_SAMPLE = `using Orders.Api.Models;

namespace Orders.Api.Services;

public sealed class OrderService(IOrderRepository repository, ILogger<OrderService> logger)
{
    private const int MaxRetries = 3;

    public async Task<bool> ProcessAsync(Order order, CancellationToken token = default)
    {
        for (var attempt = 1; attempt <= MaxRetries; attempt++)
        {
            try
            {
                await repository.SaveAsync(order, token);
                logger.LogInformation("Saved order {Id}", order.Id);
                return true;
            }
            catch (HttpRequestException ex)
            {
                logger.LogWarning(ex, "Attempt {Attempt} failed", attempt);
                await Task.Delay(500 * attempt, token);
            }
        }

        return false;
    }
}
`;

export const PYPROJECT_SAMPLE = `[project]
name = "orders-service"
version = "0.4.0"
requires-python = ">=3.12"
dependencies = ["fastapi>=0.115", "sqlalchemy>=2.0"]

[tool.ruff]
line-length = 120
`;

export const SETTINGS_JSON_SAMPLE = `{
  "editor.fontSize": 14,
  "editor.minimap.enabled": true,
  "editor.formatOnSave": true,
  "files.autoSave": "onFocusChange",
  "terminal.integrated.defaultProfile.windows": "PowerShell 7",
  "workbench.accentColor": "#4c8dff"
}
`;

export const DUMP_LOG_SAMPLE = Array.from(
  { length: 40 },
  (_, i) => `2026-11-09 10:42:${String(i).padStart(2, '0')} INFO  orders.worker  processed batch ${1200 + i} in ${30 + (i % 7)} ms`,
).join('\n');
