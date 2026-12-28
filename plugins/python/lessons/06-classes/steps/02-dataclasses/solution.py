from dataclasses import dataclass, field, replace


@dataclass
class Job:
    title: str
    company: str
    tags: list[str] = field(default_factory=list)
    remote: bool = False


@dataclass(frozen=True)
class Salary:
    amount: int
    currency: str = "INR"

    def __post_init__(self):
        if self.amount < 0:
            raise ValueError("amount can't be negative")


def raise_salary(salary, percent):
    return replace(salary, amount=salary.amount * (100 + percent) // 100)
