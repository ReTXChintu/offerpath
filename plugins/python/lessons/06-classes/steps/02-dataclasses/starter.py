from dataclasses import dataclass, field, replace


class Job:
    pass


@dataclass
class Salary:
    amount: int
    currency: str = "INR"


def raise_salary(salary, percent):
    salary.amount = salary.amount * (100 + percent) / 100
    return salary
