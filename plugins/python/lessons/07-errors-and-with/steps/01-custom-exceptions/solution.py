class AppError(Exception):
    pass


class NotFound(AppError):
    pass


class InvalidField(AppError):
    def __init__(self, field, message):
        self.field = field
        self.message = message
        super().__init__(f"{field}: {message}")


def parse_age(text):
    try:
        age = int(text)
    except ValueError as err:
        raise InvalidField("age", "must be a whole number") from err
    if not 0 <= age <= 150:
        raise InvalidField("age", "must be between 0 and 150")
    return age


def find_user(users, user_id):
    if user_id not in users:
        raise NotFound(f"user {user_id} not found")
    return users[user_id]
