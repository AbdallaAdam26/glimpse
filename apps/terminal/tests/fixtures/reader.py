@trace("read")
@checked
async def fetch(
    name: str,
) -> str:
    label = name.strip()
    prefix = "読み"
    message = prefix + label
    return format_label(message)

def format_label(value: str) -> str:
    return value.upper()

class Example:
    def method(self):
        return "method"

def outer():
    def inner():
        return "inner"
    return inner()
