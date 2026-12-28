var account = new BankAccount("Asha");
account.Deposit(2500);
Console.WriteLine($"{account.Owner}: {account.Balance}");

public class BankAccount
{
    // TODO: take an optional openingBalance (default 0) and reject a negative one
    public BankAccount(string owner)
    {
        Owner = owner;
    }

    // TODO: Owner read-only, Balance with a private setter
    public string Owner { get; set; }
    public decimal Balance { get; set; }

    // TODO: true when the balance is more than 100000
    public bool IsPremium => false;

    public void Deposit(decimal amount)
    {
        // TODO: amount <= 0 throws ArgumentOutOfRangeException
    }

    public void Withdraw(decimal amount)
    {
        // TODO: amount <= 0 throws ArgumentOutOfRangeException; more than the balance: InvalidOperationException("Insufficient funds")
    }
}
