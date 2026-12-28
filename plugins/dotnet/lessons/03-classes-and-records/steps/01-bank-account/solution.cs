var account = new BankAccount("Asha", 5000);
account.Deposit(2500);
Console.WriteLine($"{account.Owner}: {account.Balance}");

public class BankAccount
{
    public BankAccount(string owner, decimal openingBalance = 0)
    {
        if (openingBalance < 0) throw new ArgumentOutOfRangeException(nameof(openingBalance), "Opening balance can't be negative");
        Owner = owner;
        Balance = openingBalance;
    }

    public string Owner { get; }
    public decimal Balance { get; private set; }

    public bool IsPremium => Balance > 100000m;

    public void Deposit(decimal amount)
    {
        if (amount <= 0) throw new ArgumentOutOfRangeException(nameof(amount), "Amount must be positive");
        Balance += amount;
    }

    public void Withdraw(decimal amount)
    {
        if (amount <= 0) throw new ArgumentOutOfRangeException(nameof(amount), "Amount must be positive");
        if (amount > Balance) throw new InvalidOperationException("Insufficient funds");
        Balance -= amount;
    }
}
