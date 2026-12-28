def split_bill(total_cents, people):
    if people < 1:
        raise ValueError("people must be at least 1")
    share = total_cents // people
    extra = total_cents % people
    return [share + 1 if i < extra else share for i in range(people)]


def money(cents):
    return f"${cents / 100:.2f}"
